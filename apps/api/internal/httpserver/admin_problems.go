package httpserver

import (
	"encoding/json"
	"errors"
	"mime"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/awdec/modern-oj/apps/api/internal/sanitize"
	"github.com/awdec/modern-oj/apps/api/internal/store"
	"github.com/awdec/modern-oj/internal/testset"
)

const (
	maxZIPUploadBodyBytes = 65 << 20
	maxMultipartMemory    = 8 << 20
	maxStatementBytes     = 64 * 1024
)

var (
	problemCodePattern = regexp.MustCompile(`^[A-Za-z0-9_-]{2,32}$`)
	problemSlugPattern = regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*$`)
)

type adminProblemListItemResponse struct {
	ID                      int64      `json:"id"`
	Code                    string     `json:"code"`
	Slug                    string     `json:"slug"`
	Title                   string     `json:"title"`
	Difficulty              string     `json:"difficulty"`
	Visibility              string     `json:"visibility"`
	Tags                    []string   `json:"tags"`
	TimeLimitMs             int32      `json:"timeLimitMs"`
	MemoryLimitMb           int32      `json:"memoryLimitMb"`
	ActiveVersionID         *uuid.UUID `json:"activeVersionId"`
	ActiveVersionNum        int32      `json:"activeVersionNum"`
	ActiveTestsetID         *uuid.UUID `json:"activeTestsetId"`
	ActiveTestsetVersionNum int32      `json:"activeTestsetVersionNum"`
	ActiveTestsetCaseCount  int32      `json:"activeTestsetCaseCount"`
	CreatedAt               time.Time  `json:"createdAt"`
}

type adminProblemListResponse struct {
	Items      []adminProblemListItemResponse `json:"items"`
	Page       int                            `json:"page"`
	PageSize   int                            `json:"pageSize"`
	Total      int                            `json:"total"`
	TotalPages int                            `json:"totalPages"`
}

type adminProblemVersionResponse struct {
	ID            uuid.UUID `json:"id"`
	VersionNum    int32     `json:"versionNum"`
	StatementMD   string    `json:"statementMd"`
	TimeLimitMs   int32     `json:"timeLimitMs"`
	MemoryLimitMb int32     `json:"memoryLimitMb"`
	CreatedBy     uuid.UUID `json:"createdBy"`
	CreatedAt     time.Time `json:"createdAt"`
}

type adminTestCaseManifestResponse struct {
	Ordinal      int32  `json:"ordinal"`
	IsSample     bool   `json:"isSample"`
	InputBytes   int64  `json:"inputBytes"`
	OutputBytes  int64  `json:"outputBytes"`
	InputSHA256  string `json:"inputSha256"`
	OutputSHA256 string `json:"outputSha256"`
}

type adminTestSetResponse struct {
	ID                     uuid.UUID                       `json:"id"`
	VersionNum             int32                           `json:"versionNum"`
	CaseCount              int32                           `json:"caseCount"`
	TotalUncompressedBytes int64                           `json:"totalUncompressedBytes"`
	ArchiveSHA256          string                          `json:"archiveSha256"`
	CheckerType            string                          `json:"checkerType"`
	CheckerConfig          store.CheckerConfig             `json:"checkerConfig"`
	Status                 string                          `json:"status"`
	CreatedBy              uuid.UUID                       `json:"createdBy"`
	CreatedAt              time.Time                       `json:"createdAt"`
	Manifests              []adminTestCaseManifestResponse `json:"manifests"`
}

type adminProblemDetailResponse struct {
	ID              int64                         `json:"id"`
	Code            string                        `json:"code"`
	Slug            string                        `json:"slug"`
	Title           string                        `json:"title"`
	Difficulty      string                        `json:"difficulty"`
	Visibility      string                        `json:"visibility"`
	Tags            []string                      `json:"tags"`
	StatementMD     string                        `json:"statementMd"`
	TimeLimitMs     int32                         `json:"timeLimitMs"`
	MemoryLimitMb   int32                         `json:"memoryLimitMb"`
	Published       bool                          `json:"published"`
	ActiveVersionID *uuid.UUID                    `json:"activeVersionId"`
	ActiveTestsetID *uuid.UUID                    `json:"activeTestsetId"`
	CreatedAt       time.Time                     `json:"createdAt"`
	Versions        []adminProblemVersionResponse `json:"versions"`
	TestSets        []adminTestSetResponse        `json:"testSets"`
	Samples         []sampleResponse              `json:"samples"`
}

type createAdminProblemRequest struct {
	Code          string   `json:"code"`
	Slug          string   `json:"slug"`
	Title         string   `json:"title"`
	Difficulty    string   `json:"difficulty"`
	Tags          []string `json:"tags"`
	StatementMD   string   `json:"statementMd"`
	TimeLimitMs   int32    `json:"timeLimitMs"`
	MemoryLimitMb int32    `json:"memoryLimitMb"`
}

type updateAdminProblemRequest struct {
	Title          string   `json:"title"`
	Difficulty     string   `json:"difficulty"`
	Tags           []string `json:"tags"`
	StatementMD    string   `json:"statementMd"`
	TimeLimitMs    int32    `json:"timeLimitMs"`
	MemoryLimitMb  int32    `json:"memoryLimitMb"`
	SampleOrdinals *[]int32 `json:"sampleOrdinals"`
}

type publishProblemRequest struct {
	Visibility string `json:"visibility"`
}

type inlineTestCaseRequest struct {
	Input    string `json:"input"`
	Output   string `json:"output"`
	IsSample bool   `json:"isSample"`
}

type uploadInlineTestSetRequest struct {
	Cases         []inlineTestCaseRequest `json:"cases"`
	CheckerType   string                  `json:"checkerType"`
	CheckerConfig *store.CheckerConfig    `json:"checkerConfig"`
}

type activateTestSetRequest struct {
	TestSetID      uuid.UUID            `json:"testsetId"`
	SampleOrdinals *[]int32             `json:"sampleOrdinals"`
	CheckerType    string               `json:"checkerType"`
	CheckerConfig  *store.CheckerConfig `json:"checkerConfig"`
}

type verifySolutionRequest struct {
	TestSetID  *uuid.UUID `json:"testsetId"`
	Language   string     `json:"language"`
	SourceCode string     `json:"sourceCode"`
}

type solutionVerificationCaseResponse struct {
	Ordinal  int32  `json:"ordinal"`
	IsSample bool   `json:"isSample"`
	Verdict  string `json:"verdict"`
	TimeMs   int32  `json:"timeMs"`
	MemoryKb int32  `json:"memoryKb"`
}

type solutionVerificationResponse struct {
	ID               uuid.UUID                          `json:"id"`
	ProblemID        int64                              `json:"problemId"`
	ProblemVersionID *uuid.UUID                         `json:"problemVersionId"`
	TestSetID        uuid.UUID                          `json:"testsetId"`
	Language         string                             `json:"language"`
	Status           string                             `json:"status"`
	Verdict          *string                            `json:"verdict"`
	PassedCount      int32                              `json:"passedCount"`
	TotalCount       int32                              `json:"totalCount"`
	MaxTimeMs        *int32                             `json:"maxTimeMs"`
	MaxMemoryKb      *int32                             `json:"maxMemoryKb"`
	CompileLog       *string                            `json:"compileLog"`
	JudgeEnvVersion  *string                            `json:"judgeEnvVersion"`
	Cases            []solutionVerificationCaseResponse `json:"cases"`
	CreatedAt        time.Time                          `json:"createdAt"`
	FinishedAt       *time.Time                         `json:"finishedAt"`
}

type adminTagItemResponse struct {
	Name         string    `json:"name"`
	ProblemCount int       `json:"problemCount"`
	CreatedAt    time.Time `json:"createdAt"`
}

type adminTagListResponse struct {
	Items []adminTagItemResponse `json:"items"`
}

type createAdminTagRequest struct {
	Name string `json:"name"`
}

func (s *Server) handleListAdminProblems(w http.ResponseWriter, r *http.Request) {
	page, err := intQuery(r, "page", 1, 1, 1_000_000)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_page", err.Error())
		return
	}
	pageSize, err := intQuery(r, "pageSize", defaultPageSize, 1, maxPageSize)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_page_size", err.Error())
		return
	}

	query := strings.TrimSpace(r.URL.Query().Get("q"))
	if len([]rune(query)) > 200 {
		writeError(w, http.StatusBadRequest, "invalid_query", "query is too long")
		return
	}

	visibility := strings.ToUpper(strings.TrimSpace(r.URL.Query().Get("visibility")))
	if visibility == "ALL" {
		visibility = ""
	}
	if visibility != "" && visibility != "DRAFT" && visibility != "PUBLIC" && visibility != "CONTEST_ONLY" && visibility != "ARCHIVED" {
		writeError(w, http.StatusBadRequest, "invalid_visibility", "visibility must be DRAFT, PUBLIC, CONTEST_ONLY or ARCHIVED")
		return
	}

	res, err := s.store.ListAdminProblems(r.Context(), store.ListAdminProblemsParams{
		Query:      query,
		Visibility: visibility,
		Page:       page,
		PageSize:   pageSize,
	})
	if err != nil {
		s.internalError(w, r, "list admin problems", err)
		return
	}

	items := make([]adminProblemListItemResponse, 0, len(res.Items))
	for _, item := range res.Items {
		items = append(items, adminProblemListItemResponse{
			ID:                      item.ID,
			Code:                    item.Code,
			Slug:                    item.Slug,
			Title:                   item.Title,
			Difficulty:              item.Difficulty,
			Visibility:              item.Visibility,
			Tags:                    item.Tags,
			TimeLimitMs:             item.TimeLimitMs,
			MemoryLimitMb:           item.MemoryLimitMb,
			ActiveVersionID:         item.ActiveVersionID,
			ActiveVersionNum:        item.ActiveVersionNum,
			ActiveTestsetID:         item.ActiveTestsetID,
			ActiveTestsetVersionNum: item.ActiveTestsetVersionNum,
			ActiveTestsetCaseCount:  item.ActiveTestsetCaseCount,
			CreatedAt:               item.CreatedAt,
		})
	}
	totalPages := 1
	if res.Total > 0 {
		totalPages = (res.Total + pageSize - 1) / pageSize
	}

	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, adminProblemListResponse{
		Items:      items,
		Page:       page,
		PageSize:   pageSize,
		Total:      res.Total,
		TotalPages: totalPages,
	})
}

func (s *Server) handleCreateAdminProblem(w http.ResponseWriter, r *http.Request) {
	actor, _ := UserFromContext(r.Context())

	var req createAdminProblemRequest
	if err := decodeJSONBody(w, r, &req); err != nil {
		return
	}

	code := strings.TrimSpace(req.Code)
	slug := strings.ToLower(strings.TrimSpace(req.Slug))
	if !problemCodePattern.MatchString(code) {
		writeError(w, http.StatusBadRequest, "invalid_code", "code must match ^[A-Za-z0-9_-]{2,32}$")
		return
	}
	if len(slug) < 3 || len(slug) > 64 || !problemSlugPattern.MatchString(slug) {
		writeError(w, http.StatusBadRequest, "invalid_slug", "slug must be 3-64 lowercase alphanumeric hyphenated chars")
		return
	}

	title, difficulty, tags, statement, errCode, errMsg := validateProblemFields(
		req.Title, req.Difficulty, req.Tags, req.StatementMD, req.TimeLimitMs, req.MemoryLimitMb,
	)
	if errCode != "" {
		writeError(w, http.StatusBadRequest, errCode, errMsg)
		return
	}

	detail, err := s.store.CreateAdminProblem(r.Context(), store.CreateAdminProblemParams{
		Code:          code,
		Slug:          slug,
		Title:         title,
		Difficulty:    difficulty,
		Tags:          tags,
		StatementMD:   statement,
		TimeLimitMs:   req.TimeLimitMs,
		MemoryLimitMb: req.MemoryLimitMb,
		CreatedBy:     actor.ID,
	})
	switch {
	case errors.Is(err, store.ErrProblemCodeTaken):
		writeError(w, http.StatusConflict, "code_taken", "problem code already exists")
		return
	case errors.Is(err, store.ErrProblemSlugTaken):
		writeError(w, http.StatusConflict, "slug_taken", "problem slug already exists")
		return
	case err != nil:
		s.internalError(w, r, "create admin problem", err)
		return
	}

	s.recordAudit(r, actor.ID, "admin.problem_created", "problem", strconv.FormatInt(detail.ID, 10), map[string]any{
		"code": detail.Code,
		"slug": detail.Slug,
	})
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusCreated, toAdminProblemDetailResponse(detail))
}

func (s *Server) handleGetAdminProblem(w http.ResponseWriter, r *http.Request) {
	id, ok := parseProblemIDParam(w, r)
	if !ok {
		return
	}
	detail, err := s.store.GetAdminProblem(r.Context(), id)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "problem not found")
		return
	}
	if err != nil {
		s.internalError(w, r, "get admin problem", err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, toAdminProblemDetailResponse(detail))
}

func (s *Server) handleUpdateAdminProblem(w http.ResponseWriter, r *http.Request) {
	actor, _ := UserFromContext(r.Context())
	id, ok := parseProblemIDParam(w, r)
	if !ok {
		return
	}

	var req updateAdminProblemRequest
	if err := decodeJSONBody(w, r, &req); err != nil {
		return
	}

	title, difficulty, tags, statement, errCode, errMsg := validateProblemFields(
		req.Title, req.Difficulty, req.Tags, req.StatementMD, req.TimeLimitMs, req.MemoryLimitMb,
	)
	if errCode != "" {
		writeError(w, http.StatusBadRequest, errCode, errMsg)
		return
	}

	detail, err := s.store.UpdateAdminProblem(r.Context(), store.UpdateAdminProblemParams{
		ID:             id,
		Title:          title,
		Difficulty:     difficulty,
		Tags:           tags,
		StatementMD:    statement,
		TimeLimitMs:    req.TimeLimitMs,
		MemoryLimitMb:  req.MemoryLimitMb,
		SampleOrdinals: req.SampleOrdinals,
		UpdatedBy:      actor.ID,
	})
	switch {
	case errors.Is(err, store.ErrNotFound):
		writeError(w, http.StatusNotFound, "not_found", "problem not found")
		return
	case errors.Is(err, store.ErrInvalidTestSet):
		writeError(w, http.StatusBadRequest, "invalid_sample_ordinals", err.Error())
		return
	case err != nil:
		s.internalError(w, r, "update admin problem", err)
		return
	}

	s.recordAudit(r, actor.ID, "admin.problem_updated", "problem", strconv.FormatInt(id, 10), map[string]any{
		"activeVersionId": detail.ActiveVersionID,
	})
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, toAdminProblemDetailResponse(detail))
}

func (s *Server) handlePublishAdminProblem(w http.ResponseWriter, r *http.Request) {
	actor, _ := UserFromContext(r.Context())
	id, ok := parseProblemIDParam(w, r)
	if !ok {
		return
	}

	visibility := "PUBLIC"
	if r.ContentLength != 0 {
		var req publishProblemRequest
		if err := decodeJSONBody(w, r, &req); err != nil {
			return
		}
		if req.Visibility != "" {
			if req.Visibility != "PUBLIC" && req.Visibility != "CONTEST_ONLY" {
				writeError(w, http.StatusBadRequest, "invalid_visibility", "visibility must be PUBLIC or CONTEST_ONLY")
				return
			}
			visibility = req.Visibility
		}
	}

	detail, err := s.store.PublishAdminProblem(r.Context(), id, visibility)
	switch {
	case errors.Is(err, store.ErrNotFound):
		writeError(w, http.StatusNotFound, "not_found", "problem not found")
		return
	case errors.Is(err, store.ErrMissingActiveTestSet):
		writeError(w, http.StatusBadRequest, "missing_active_testset", "problem must have an active READY test set before publishing")
		return
	case err != nil:
		s.internalError(w, r, "publish admin problem", err)
		return
	}

	s.recordAudit(r, actor.ID, "admin.problem_published", "problem", strconv.FormatInt(id, 10), map[string]any{
		"visibility": detail.Visibility,
	})
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, toAdminProblemDetailResponse(detail))
}

func (s *Server) handleArchiveAdminProblem(w http.ResponseWriter, r *http.Request) {
	actor, _ := UserFromContext(r.Context())
	id, ok := parseProblemIDParam(w, r)
	if !ok {
		return
	}

	detail, err := s.store.ArchiveAdminProblem(r.Context(), id)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "problem not found")
		return
	}
	if err != nil {
		s.internalError(w, r, "archive admin problem", err)
		return
	}

	s.recordAudit(r, actor.ID, "admin.problem_archived", "problem", strconv.FormatInt(id, 10), nil)
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, toAdminProblemDetailResponse(detail))
}

func (s *Server) handleUploadAdminProblemTestSet(w http.ResponseWriter, r *http.Request) {
	actor, _ := UserFromContext(r.Context())
	id, ok := parseProblemIDParam(w, r)
	if !ok {
		return
	}

	// Extend per-request deadlines beyond the default 20s/30s HTTP server limits
	// so up to 64 MiB ZIP uploads can finish within the 60s route timeout.
	rc := http.NewResponseController(w)
	_ = rc.SetReadDeadline(time.Now().Add(75 * time.Second))
	_ = rc.SetWriteDeadline(time.Now().Add(75 * time.Second))

	mediaType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil {
		writeError(w, http.StatusUnsupportedMediaType, "unsupported_media_type", "Content-Type must be multipart/form-data or application/json")
		return
	}

	var uploaded store.AdminTestSet
	switch mediaType {
	case "multipart/form-data":
		r.Body = http.MaxBytesReader(w, r.Body, maxZIPUploadBodyBytes)
		if parseErr := r.ParseMultipartForm(maxMultipartMemory); parseErr != nil {
			var maxBytesError *http.MaxBytesError
			if errors.As(parseErr, &maxBytesError) {
				writeError(w, http.StatusRequestEntityTooLarge, "request_too_large", "ZIP upload exceeds 65 MiB")
				return
			}
			writeError(w, http.StatusBadRequest, "invalid_multipart", "invalid multipart form upload")
			return
		}
		if r.MultipartForm != nil {
			defer func() { _ = r.MultipartForm.RemoveAll() }()
		}
		file, _, fileErr := r.FormFile("file")
		if fileErr != nil {
			writeError(w, http.StatusBadRequest, "missing_file", "multipart field 'file' is required")
			return
		}
		defer file.Close()

		sampleOrdinals, ordErr := parseSampleOrdinalsField(r.FormValue("sampleOrdinals"))
		if ordErr != nil {
			writeError(w, http.StatusBadRequest, "invalid_sample_ordinals", ordErr.Error())
			return
		}
		checkerOpts, chkErr := parseMultipartCheckerOptions(r)
		if chkErr != nil {
			writeError(w, http.StatusBadRequest, "invalid_checker", chkErr.Error())
			return
		}
		uploaded, err = s.store.UploadAdminProblemTestSetZIP(r.Context(), id, actor.ID, file, sampleOrdinals, checkerOpts)
	case "application/json":
		var req uploadInlineTestSetRequest
		if err := decodeJSONBody(w, r, &req); err != nil {
			return
		}
		if len(req.Cases) == 0 || len(req.Cases) > testset.MaxArchiveFiles {
			writeError(w, http.StatusBadRequest, "invalid_cases", "cases must contain between 1 and 400 items")
			return
		}
		checkerOpts, chkErr := parseJSONCheckerOptions(req.CheckerType, req.CheckerConfig)
		if chkErr != nil {
			writeError(w, http.StatusBadRequest, "invalid_checker", chkErr.Error())
			return
		}
		cases := make([]testset.Case, 0, len(req.Cases))
		for index, item := range req.Cases {
			cases = append(cases, testset.Case{
				Ordinal:  int32(index + 1),
				IsSample: item.IsSample,
				Input:    item.Input,
				Output:   item.Output,
			})
		}
		uploaded, err = s.store.UploadAdminProblemTestSetCases(r.Context(), id, actor.ID, cases, checkerOpts)
	default:
		writeError(w, http.StatusUnsupportedMediaType, "unsupported_media_type", "Content-Type must be multipart/form-data or application/json")
		return
	}

	switch {
	case errors.Is(err, store.ErrNotFound):
		writeError(w, http.StatusNotFound, "not_found", "problem not found")
		return
	case errors.Is(err, store.ErrInvalidTestSet):
		writeError(w, http.StatusBadRequest, "invalid_testset", err.Error())
		return
	case err != nil:
		s.internalError(w, r, "upload problem testset", err)
		return
	}

	s.recordAudit(r, actor.ID, "admin.testset_uploaded", "testset", uploaded.ID.String(), map[string]any{
		"problemId":  id,
		"versionNum": uploaded.VersionNum,
		"caseCount":  uploaded.CaseCount,
	})
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusCreated, toAdminTestSetResponse(uploaded))
}

func (s *Server) handleActivateAdminProblemTestSet(w http.ResponseWriter, r *http.Request) {
	actor, _ := UserFromContext(r.Context())
	id, ok := parseProblemIDParam(w, r)
	if !ok {
		return
	}

	var req activateTestSetRequest
	if err := decodeJSONBody(w, r, &req); err != nil {
		return
	}
	if req.TestSetID == uuid.Nil {
		writeError(w, http.StatusBadRequest, "invalid_testset_id", "testsetId is required")
		return
	}
	checkerOpts, chkErr := parseJSONCheckerOptions(req.CheckerType, req.CheckerConfig)
	if chkErr != nil {
		writeError(w, http.StatusBadRequest, "invalid_checker", chkErr.Error())
		return
	}

	detail, err := s.store.ActivateAdminProblemTestSet(r.Context(), id, req.TestSetID, req.SampleOrdinals, checkerOpts)
	switch {
	case errors.Is(err, store.ErrNotFound):
		writeError(w, http.StatusNotFound, "not_found", "problem or test set not found")
		return
	case errors.Is(err, store.ErrTestSetNotReady):
		writeError(w, http.StatusBadRequest, "testset_not_ready", "test set must be READY before activation")
		return
	case errors.Is(err, store.ErrInvalidTestSet):
		writeError(w, http.StatusBadRequest, "invalid_sample_ordinals", err.Error())
		return
	case err != nil:
		s.internalError(w, r, "activate problem testset", err)
		return
	}

	s.recordAudit(r, actor.ID, "admin.testset_activated", "problem", strconv.FormatInt(id, 10), map[string]any{
		"testsetId": req.TestSetID.String(),
	})
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, toAdminProblemDetailResponse(detail))
}

func (s *Server) handleVerifyAdminProblemSolution(w http.ResponseWriter, r *http.Request) {
	actor, _ := UserFromContext(r.Context())
	id, ok := parseProblemIDParam(w, r)
	if !ok {
		return
	}

	var req verifySolutionRequest
	if err := decodeJSONBody(w, r, &req); err != nil {
		return
	}
	if !isSupportedLanguage(req.Language) {
		writeError(w, http.StatusBadRequest, "invalid_language", "language must be cpp20 or python3")
		return
	}
	if strings.TrimSpace(req.SourceCode) == "" {
		writeError(w, http.StatusBadRequest, "empty_source", "sourceCode must not be empty")
		return
	}
	if len([]byte(req.SourceCode)) > maxSourceBytes {
		writeError(w, http.StatusBadRequest, "source_too_large", "sourceCode exceeds 64 KiB")
		return
	}

	verification, err := s.store.CreateSolutionVerification(r.Context(), store.CreateSolutionVerificationParams{
		ProblemID:   id,
		TestSetID:   req.TestSetID,
		RequestedBy: actor.ID,
		Language:    req.Language,
		SourceCode:  req.SourceCode,
	})
	switch {
	case errors.Is(err, store.ErrNotFound):
		writeError(w, http.StatusNotFound, "not_found", "problem or test set not found")
		return
	case errors.Is(err, store.ErrMissingActiveTestSet), errors.Is(err, store.ErrTestSetNotReady):
		writeError(w, http.StatusBadRequest, "testset_not_ready", err.Error())
		return
	case err != nil:
		s.internalError(w, r, "create solution verification", err)
		return
	}

	s.recordAudit(r, actor.ID, "admin.solution_verify_requested", "problem", strconv.FormatInt(id, 10), map[string]any{
		"verificationId": verification.ID.String(),
		"testsetId":      verification.TestSetID.String(),
		"language":       verification.Language,
	})

	current := verification
	if s.sampleWaitTimeout > 0 {
		deadline := time.Now().Add(s.sampleWaitTimeout)
		ticker := time.NewTicker(100 * time.Millisecond)
		defer ticker.Stop()

		for time.Now().Before(deadline) {
			select {
			case <-r.Context().Done():
				return
			case <-ticker.C:
				latest, pollErr := s.store.GetSolutionVerification(r.Context(), id, verification.ID)
				if pollErr == nil {
					current = latest
					if current.Status == "FINISHED" {
						w.Header().Set("Cache-Control", "no-store")
						writeJSON(w, http.StatusOK, toSolutionVerificationResponse(current))
						return
					}
				}
			}
		}
	}

	w.Header().Set("Cache-Control", "no-store")
	statusCode := http.StatusAccepted
	if current.Status == "FINISHED" {
		statusCode = http.StatusOK
	}
	writeJSON(w, statusCode, toSolutionVerificationResponse(current))
}

func (s *Server) handleGetAdminProblemVerification(w http.ResponseWriter, r *http.Request) {
	id, ok := parseProblemIDParam(w, r)
	if !ok {
		return
	}
	verificationID, err := uuid.Parse(chi.URLParam(r, "verificationId"))
	if err != nil {
		writeError(w, http.StatusNotFound, "not_found", "verification not found")
		return
	}

	verification, err := s.store.GetSolutionVerification(r.Context(), id, verificationID)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "verification not found")
		return
	}
	if err != nil {
		s.internalError(w, r, "get solution verification", err)
		return
	}

	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, toSolutionVerificationResponse(verification))
}

func (s *Server) handleListAdminTags(w http.ResponseWriter, r *http.Request) {
	tags, err := s.store.ListAdminTags(r.Context())
	if err != nil {
		s.internalError(w, r, "list admin tags", err)
		return
	}
	items := make([]adminTagItemResponse, 0, len(tags))
	for _, tag := range tags {
		items = append(items, adminTagItemResponse{
			Name:         tag.Name,
			ProblemCount: tag.ProblemCount,
			CreatedAt:    tag.CreatedAt,
		})
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, adminTagListResponse{Items: items})
}

func (s *Server) handleCreateAdminTag(w http.ResponseWriter, r *http.Request) {
	actor, _ := UserFromContext(r.Context())

	var req createAdminTagRequest
	if err := decodeJSONBody(w, r, &req); err != nil {
		return
	}
	name, err := normalizeTag(req.Name)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_tag", err.Error())
		return
	}

	created, err := s.store.CreateAdminTag(r.Context(), name, actor.ID)
	switch {
	case errors.Is(err, store.ErrTagExists):
		writeError(w, http.StatusConflict, "tag_exists", "tag already exists")
		return
	case err != nil:
		s.internalError(w, r, "create admin tag", err)
		return
	}

	s.recordAudit(r, actor.ID, "admin.tag_created", "tag", created.Name, nil)
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusCreated, adminTagItemResponse{
		Name:         created.Name,
		ProblemCount: created.ProblemCount,
		CreatedAt:    created.CreatedAt,
	})
}

func parseProblemIDParam(w http.ResponseWriter, r *http.Request) (int64, bool) {
	raw := chi.URLParam(r, "id")
	id, err := strconv.ParseInt(raw, 10, 64)
	if err != nil || id <= 0 {
		writeError(w, http.StatusNotFound, "not_found", "problem not found")
		return 0, false
	}
	return id, true
}

func validateProblemFields(
	rawTitle, rawDifficulty string,
	rawTags []string,
	rawStatement string,
	timeLimitMs, memoryLimitMb int32,
) (title, difficulty string, tags []string, statement, errCode, errMsg string) {
	title = sanitize.PlainText(rawTitle, false)
	if len([]rune(title)) == 0 || len([]rune(title)) > 120 {
		return "", "", nil, "", "invalid_title", "title must be 1-120 characters"
	}
	difficulty = strings.ToLower(strings.TrimSpace(rawDifficulty))
	if difficulty != "easy" && difficulty != "medium" && difficulty != "hard" {
		return "", "", nil, "", "invalid_difficulty", "difficulty must be easy, medium or hard"
	}
	if len(rawTags) > 20 {
		return "", "", nil, "", "invalid_tags", "tags cannot exceed 20 items"
	}
	seen := make(map[string]bool, len(rawTags))
	tags = make([]string, 0, len(rawTags))
	for _, rawTag := range rawTags {
		tag, err := normalizeTag(rawTag)
		if err != nil {
			return "", "", nil, "", "invalid_tags", err.Error()
		}
		if !seen[tag] {
			seen[tag] = true
			tags = append(tags, tag)
		}
	}
	statement = sanitize.Markdown(rawStatement)
	if statement == "" {
		return "", "", nil, "", "empty_statement", "statementMd must not be empty"
	}
	if len([]byte(statement)) > maxStatementBytes {
		return "", "", nil, "", "statement_too_large", "statementMd exceeds 64 KiB"
	}
	if timeLimitMs < 100 || timeLimitMs > 10000 {
		return "", "", nil, "", "invalid_time_limit", "timeLimitMs must be between 100 and 10000"
	}
	if memoryLimitMb < 16 || memoryLimitMb > 1024 {
		return "", "", nil, "", "invalid_memory_limit", "memoryLimitMb must be between 16 and 1024"
	}
	return title, difficulty, tags, statement, "", ""
}

func normalizeTag(raw string) (string, error) {
	for _, r := range raw {
		if unicode.IsControl(r) {
			return "", errors.New("tag must not contain control characters")
		}
	}
	name := sanitize.Tag(raw)
	if name == "" || len([]rune(name)) > 32 {
		return "", errors.New("tag must be 1-32 characters")
	}
	return name, nil
}

func parseSampleOrdinalsField(raw string) ([]int32, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return nil, nil
	}
	if strings.HasPrefix(trimmed, "[") {
		var list []int32
		if err := json.Unmarshal([]byte(trimmed), &list); err != nil {
			return nil, errors.New("sampleOrdinals must be a JSON integer array or comma-separated list")
		}
		return list, nil
	}
	parts := strings.Split(trimmed, ",")
	out := make([]int32, 0, len(parts))
	for _, p := range parts {
		p = strings.TrimSpace(p)
		if p == "" {
			continue
		}
		val, err := strconv.ParseInt(p, 10, 32)
		if err != nil {
			return nil, errors.New("sampleOrdinals must contain valid integers")
		}
		out = append(out, int32(val))
	}
	return out, nil
}

func parseMultipartCheckerOptions(r *http.Request) (*store.TestSetCheckerOptions, error) {
	checkerType := strings.TrimSpace(r.FormValue("checkerType"))
	rawAbs := strings.TrimSpace(r.FormValue("absEps"))
	rawRel := strings.TrimSpace(r.FormValue("relEps"))
	if checkerType == "" && rawAbs == "" && rawRel == "" {
		return nil, nil
	}
	var cfg *store.CheckerConfig
	if rawAbs != "" || rawRel != "" {
		parsedCfg := store.CheckerConfig{AbsEps: 1e-6, RelEps: 1e-6}
		if rawAbs != "" {
			v, err := strconv.ParseFloat(rawAbs, 64)
			if err != nil {
				return nil, errors.New("absEps must be a number")
			}
			parsedCfg.AbsEps = v
		}
		if rawRel != "" {
			v, err := strconv.ParseFloat(rawRel, 64)
			if err != nil {
				return nil, errors.New("relEps must be a number")
			}
			parsedCfg.RelEps = v
		}
		cfg = &parsedCfg
	}
	return parseJSONCheckerOptions(checkerType, cfg)
}

func parseJSONCheckerOptions(checkerType string, cfg *store.CheckerConfig) (*store.TestSetCheckerOptions, error) {
	if strings.TrimSpace(checkerType) == "" && cfg == nil {
		return nil, nil
	}
	if _, _, _, err := store.NormalizeTestSetChecker(checkerType, cfg); err != nil {
		return nil, err
	}
	return &store.TestSetCheckerOptions{
		CheckerType:   checkerType,
		CheckerConfig: cfg,
	}, nil
}

func toAdminTestSetResponse(ts store.AdminTestSet) adminTestSetResponse {
	manifests := make([]adminTestCaseManifestResponse, 0, len(ts.Manifests))
	for _, m := range ts.Manifests {
		manifests = append(manifests, adminTestCaseManifestResponse{
			Ordinal:      m.Ordinal,
			IsSample:     m.IsSample,
			InputBytes:   m.InputBytes,
			OutputBytes:  m.OutputBytes,
			InputSHA256:  m.InputSHA256,
			OutputSHA256: m.OutputSHA256,
		})
	}
	return adminTestSetResponse{
		ID:                     ts.ID,
		VersionNum:             ts.VersionNum,
		CaseCount:              ts.CaseCount,
		TotalUncompressedBytes: ts.TotalUncompressedBytes,
		ArchiveSHA256:          ts.ArchiveSHA256,
		CheckerType:            ts.CheckerType,
		CheckerConfig:          ts.CheckerConfig,
		Status:                 ts.Status,
		CreatedBy:              ts.CreatedBy,
		CreatedAt:              ts.CreatedAt,
		Manifests:              manifests,
	}
}

func toAdminProblemDetailResponse(detail store.AdminProblemDetail) adminProblemDetailResponse {
	versions := make([]adminProblemVersionResponse, 0, len(detail.Versions))
	for _, v := range detail.Versions {
		versions = append(versions, adminProblemVersionResponse{
			ID:            v.ID,
			VersionNum:    v.VersionNum,
			StatementMD:   v.StatementMD,
			TimeLimitMs:   v.TimeLimitMs,
			MemoryLimitMb: v.MemoryLimitMb,
			CreatedBy:     v.CreatedBy,
			CreatedAt:     v.CreatedAt,
		})
	}
	testSets := make([]adminTestSetResponse, 0, len(detail.TestSets))
	for _, ts := range detail.TestSets {
		testSets = append(testSets, toAdminTestSetResponse(ts))
	}
	samples := make([]sampleResponse, 0, len(detail.Samples))
	for _, sample := range detail.Samples {
		samples = append(samples, sampleResponse{Input: sample.Input, Output: sample.Output})
	}
	return adminProblemDetailResponse{
		ID:              detail.ID,
		Code:            detail.Code,
		Slug:            detail.Slug,
		Title:           detail.Title,
		Difficulty:      detail.Difficulty,
		Visibility:      detail.Visibility,
		Tags:            detail.Tags,
		StatementMD:     detail.StatementMD,
		TimeLimitMs:     detail.TimeLimitMs,
		MemoryLimitMb:   detail.MemoryLimitMb,
		Published:       detail.Published,
		ActiveVersionID: detail.ActiveVersionID,
		ActiveTestsetID: detail.ActiveTestsetID,
		CreatedAt:       detail.CreatedAt,
		Versions:        versions,
		TestSets:        testSets,
		Samples:         samples,
	}
}

func toSolutionVerificationResponse(v store.SolutionVerification) solutionVerificationResponse {
	cases := make([]solutionVerificationCaseResponse, 0, len(v.Cases))
	for _, c := range v.Cases {
		cases = append(cases, solutionVerificationCaseResponse{
			Ordinal:  c.Ordinal,
			IsSample: c.IsSample,
			Verdict:  c.Verdict,
			TimeMs:   c.TimeMs,
			MemoryKb: c.MemoryKb,
		})
	}
	return solutionVerificationResponse{
		ID:               v.ID,
		ProblemID:        v.ProblemID,
		ProblemVersionID: v.ProblemVersionID,
		TestSetID:        v.TestSetID,
		Language:         v.Language,
		Status:           v.Status,
		Verdict:          v.Verdict,
		PassedCount:      v.PassedCount,
		TotalCount:       v.TotalCount,
		MaxTimeMs:        v.MaxTimeMs,
		MaxMemoryKb:      v.MaxMemoryKb,
		CompileLog:       v.CompileLog,
		JudgeEnvVersion:  v.JudgeEnvVersion,
		Cases:            cases,
		CreatedAt:        v.CreatedAt,
		FinishedAt:       v.FinishedAt,
	}
}
