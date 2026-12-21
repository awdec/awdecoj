package httpserver

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"image"
	"image/jpeg"
	"image/png"
	"io"
	"mime"
	"net/http"
	"regexp"
	"strings"

	"github.com/awdec/modern-oj/apps/api/internal/auth"
	"github.com/awdec/modern-oj/apps/api/internal/store"
	"github.com/awdec/modern-oj/internal/objstore"
	"github.com/go-chi/chi/v5"
)

const (
	maxImageBytes = 5 << 20
	imagePrefix   = "statement-images/"
	imagePath     = "/api/v1/" + imagePrefix
)

var imageName = regexp.MustCompile(`^[0-9a-f]{64}\.(png|jpg)$`)

func (s *Server) handleUploadStatementImage(w http.ResponseWriter, r *http.Request) {
	user, _ := UserFromContext(r.Context())
	if s.objects == nil {
		writeError(w, http.StatusServiceUnavailable, "storage_unavailable", "图片存储暂不可用")
		return
	}
	if ok, retry := s.imageLimiter.Allow(user.ID.String()); !ok {
		w.Header().Set("Retry-After", retrySeconds(retry))
		writeError(w, http.StatusTooManyRequests, "rate_limited", "上传过于频繁，请稍后重试")
		return
	}
	typ, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || (typ != "image/png" && typ != "image/jpeg") {
		writeError(w, http.StatusUnsupportedMediaType, "invalid_image", "请选择 PNG 或 JPEG 图片")
		return
	}
	// 同时限制压缩体积、展开像素和并发解码数，避免小文件耗尽内存。
	select {
	case s.imageSlots <- struct{}{}:
		defer func() { <-s.imageSlots }()
	default:
		writeError(w, http.StatusTooManyRequests, "image_busy", "图片处理中，请稍后重试")
		return
	}
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxImageBytes))
	if err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			writeError(w, http.StatusRequestEntityTooLarge, "image_too_large", "图片不能超过 5 MiB")
		} else {
			writeError(w, http.StatusBadRequest, "read_failed", "图片读取失败")
		}
		return
	}
	cfg, format, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || "image/"+format != typ {
		writeError(w, http.StatusUnsupportedMediaType, "invalid_image", "图片格式无效或与文件类型不符")
		return
	}
	if cfg.Width > 8192 || cfg.Height > 8192 || cfg.Width*cfg.Height > 8000000 {
		writeError(w, http.StatusRequestEntityTooLarge, "image_too_large", "图片单边不能超过 8192 像素，总像素不能超过 800 万")
		return
	}
	img, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		writeError(w, http.StatusUnsupportedMediaType, "invalid_image", "图片损坏，请重新选择")
		return
	}
	var out bytes.Buffer
	ext := ".png"
	if format == "jpeg" {
		ext = ".jpg"
		err = jpeg.Encode(&out, img, &jpeg.Options{Quality: 92})
	} else {
		err = png.Encode(&out, img)
	}
	if err != nil {
		s.internalError(w, r, "encode statement image", err)
		return
	}
	if out.Len() > maxImageBytes {
		writeError(w, http.StatusRequestEntityTooLarge, "image_too_large", "处理后图片超过 5 MiB，请缩小后重试")
		return
	}
	sum := sha256.Sum256(out.Bytes())
	digest := hex.EncodeToString(sum[:])
	name := digest + ext
	err = s.objects.Put(r.Context(), objstore.PutInput{
		Key: imagePrefix + name, Body: bytes.NewReader(out.Bytes()),
		Size: int64(out.Len()), SHA256: digest,
	})
	if err != nil {
		s.internalError(w, r, "store statement image", err)
		return
	}
	s.recordAudit(r, user.ID, "statement_image.uploaded", "statement_image", name, map[string]any{"bytes": out.Len()})
	writeJSON(w, http.StatusCreated, map[string]string{"url": imagePath + name})
}

func (s *Server) handleStatementImage(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("Cross-Origin-Resource-Policy", "same-origin")
	missing := func() { writeError(w, http.StatusNotFound, "not_found", "图片不存在") }
	name := chi.URLParam(r, "name")
	if !imageName.MatchString(name) {
		missing()
		return
	}
	user, _ := UserFromContext(r.Context())
	if !s.authService.HasRole(user, auth.RoleAdmin) && !s.authService.HasRole(user, auth.RoleProblemSetter) {
		slug := r.URL.Query().Get("problem")
		if len(slug) > 64 || !problemSlugPattern.MatchString(slug) {
			missing()
			return
		}
		statement, err := s.store.GetPublishedStatement(r.Context(), slug)
		if errors.Is(err, store.ErrNotFound) {
			missing()
			return
		}
		if err != nil {
			s.internalError(w, r, "load statement for image", err)
			return
		}
		if !strings.Contains(statement, imagePath+name) {
			missing()
			return
		}
	}
	if s.objects == nil {
		writeError(w, http.StatusServiceUnavailable, "storage_unavailable", "图片存储暂不可用")
		return
	}
	file, err := s.objects.Get(r.Context(), imagePrefix+name)
	if errors.Is(err, objstore.ErrNotFound) {
		missing()
		return
	}
	if err != nil {
		s.internalError(w, r, "read statement image", err)
		return
	}
	defer file.Close()
	typ := "image/png"
	if strings.HasSuffix(name, ".jpg") {
		typ = "image/jpeg"
	}
	w.Header().Set("Content-Type", typ)
	if _, err = io.Copy(w, io.LimitReader(file, maxImageBytes)); err != nil {
		s.logger.Warn("stream statement image", "error", err)
	}
}
