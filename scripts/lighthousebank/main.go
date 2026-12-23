// Command lighthousebank exports only Stable problem data for the first cloud deployment.
package main

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"maps"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

const stable = "../myoj-runtime/stable"
const revision = "c0201f07e6f3fab2b415e20e327bfb877a11eade"
const creator = "'00000000-0000-0000-0000-000000000001'::uuid as created_by"

var tables = []struct{ name, fields, order string }{
	{"problems", "id,code,slug,title,difficulty,tags,statement_md,time_limit_ms,memory_limit_mb,published,created_at,visibility,active_version_id,active_testset_id", "id"},
	{"problem_versions", "id,problem_id,version_num,statement_md,time_limit_ms,memory_limit_kb,language_overrides,created_at," + creator, "problem_id,version_num"},
	{"problem_tags", "name,created_at," + creator, "name"},
	{"test_sets", "id,problem_id,version_num,storage_key,archive_sha256,case_count,total_uncompressed_bytes,checker_type,checker_config,status,created_at," + creator, "problem_id,version_num"},
	{"test_case_manifests", "testset_id,ordinal,is_sample,input_object_key,output_object_key,input_sha256,output_sha256,input_bytes,output_bytes", "testset_id,ordinal"},
	{"test_cases", "id,problem_id,ordinal,input_text,expected_output_text,is_sample", "id"},
}

type bank struct {
	Revision string
	Tables   map[string]json.RawMessage
}
type object struct {
	Digest string
	Size   int64
}

var keyPattern = regexp.MustCompile(`^(uploads/)?testsets/[0-9a-f-]{36}/(archive\.zip|cases/[0-9]+\.(in|out))$`)
var hashPattern = regexp.MustCompile(`^[a-f0-9]{64}$`)
var images = regexp.MustCompile(`/api/v1/(statement-images/([a-f0-9]{64})\.(?:png|jpg))`)

func (b bank) objects() (map[string]object, error) {
	refs := map[string]object{}
	add := func(key, d string, n int64) error {
		v := object{d, n}
		old, ok := refs[key]
		if !keyPattern.MatchString(key) || !hashPattern.MatchString(d) || (ok && old != v) {
			return errors.New("对象路径或摘要异常")
		}
		refs[key] = v
		return nil
	}
	for _, name := range []string{"problems", "problem_versions"} {
		var rows []struct {
			Statement string `json:"statement_md"`
		}
		if err := json.Unmarshal(b.Tables[name], &rows); err != nil {
			return nil, err
		}
		for _, row := range rows {
			for _, m := range images.FindAllStringSubmatch(row.Statement, -1) {
				refs[m[1]] = object{m[2], -1}
			}
		}
	}
	var sets []struct {
		ID     string
		Status string
		Count  int    `json:"case_count"`
		Key    string `json:"storage_key"`
		Digest string `json:"archive_sha256"`
	}
	var cases []struct {
		ID      string `json:"testset_id"`
		In      string `json:"input_object_key"`
		Out     string `json:"output_object_key"`
		InHash  string `json:"input_sha256"`
		OutHash string `json:"output_sha256"`
		InSize  int64  `json:"input_bytes"`
		OutSize int64  `json:"output_bytes"`
	}
	if err := json.Unmarshal(b.Tables["test_sets"], &sets); err != nil {
		return nil, err
	}
	if err := json.Unmarshal(b.Tables["test_case_manifests"], &cases); err != nil {
		return nil, err
	}
	counts := map[string]int{}
	for _, c := range cases {
		if c.InSize < 0 || c.OutSize < 0 {
			return nil, errors.New("测试点长度异常")
		}
		if err := add(c.In, c.InHash, c.InSize); err != nil {
			return nil, err
		}
		if err := add(c.Out, c.OutHash, c.OutSize); err != nil {
			return nil, err
		}
		counts[c.ID]++
	}
	for _, s := range sets {
		if s.Status != "READY" || s.Count != counts[s.ID] || s.Count == 0 {
			return nil, errors.New("测试集未就绪或清单数量异常")
		}
		delete(counts, s.ID)
		if err := add(s.Key, s.Digest, -1); err != nil {
			return nil, err
		}
	}
	if len(counts) > 0 || len(sets) == 0 {
		return nil, errors.New("测试集关联异常")
	}
	return refs, nil
}

func snapshot(ctx context.Context) (bank, error) {
	b := bank{revision, map[string]json.RawMessage{}}
	rev, err := os.ReadFile(stable + "/release-revision")
	if err != nil || strings.TrimSpace(string(rev)) != revision {
		return b, errors.New("请在开发仓库执行，核对 Stable 版本")
	}
	key, err := os.ReadFile(stable + "/config/app.key")
	if err != nil {
		return b, errors.New("无法读取 Stable 应用配置")
	}
	cfg, err := pgx.ParseConfig("postgres://oj_app@127.0.0.1:5433/oj_stable?sslmode=disable&connect_timeout=5")
	if err != nil {
		return b, errors.New("连接配置错误")
	}
	cfg.Password = strings.TrimSpace(string(key))
	cfg.Fallbacks = nil
	cfg.RuntimeParams = map[string]string{"default_transaction_read_only": "on", "search_path": "public"}
	db, err := pgx.ConnectConfig(ctx, cfg)
	if err != nil {
		return b, errors.New("无法连接本机 Stable PostgreSQL，请检查 127.0.0.1:5433 和应用凭据")
	}
	defer db.Close(ctx)
	tx, err := db.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return b, errors.New("只读事务失败")
	}
	defer tx.Rollback(ctx)
	var ok bool
	err = tx.QueryRow(ctx, `select current_database()='oj_stable' and current_user='oj_app' and
 (select max(version_id) from goose_db_version where is_applied)=13 and exists(select from problems) and
 not exists(select from problems p where
 (active_version_id is not null and not exists(select from problem_versions v where v.id=p.active_version_id and v.problem_id=p.id)) or
 (active_testset_id is not null and not exists(select from test_sets s where s.id=p.active_testset_id and s.problem_id=p.id)))`).Scan(&ok)
	if err != nil || !ok {
		return b, errors.New("Stable 数据库、版本或题目关联检查失败")
	}
	for _, t := range tables {
		var data []byte
		sql := fmt.Sprintf("select coalesce(jsonb_agg(r order by %s),'[]'::jsonb) from (select %s from %s) r", t.order, t.fields, t.name)
		if err = tx.QueryRow(ctx, sql).Scan(&data); err != nil {
			return b, fmt.Errorf("读取 %s 失败", t.name)
		}
		b.Tables[t.name] = data
		var rows []json.RawMessage
		if err = json.Unmarshal(data, &rows); err != nil {
			return b, errors.New("快照格式异常")
		}
		fmt.Println(t.name, len(rows))
	}
	return b, tx.Commit(ctx)
}

func copyChecked(w io.Writer, r io.Reader, v object) error {
	h := sha256.New()
	n, err := io.Copy(io.MultiWriter(w, h), r)
	if err != nil {
		return err
	}
	if (v.Size >= 0 && n != v.Size) || fmt.Sprintf("%x", h.Sum(nil)) != v.Digest {
		return errors.New("对象长度或 SHA256 不匹配")
	}
	return nil
}

func pack(f *os.File, root *os.Root, b bank) error {
	refs, err := b.objects()
	if err != nil {
		return err
	}
	z := zip.NewWriter(f)
	meta, err := json.Marshal(b)
	if err != nil {
		return err
	}
	w, err := z.Create("bank.json")
	if err != nil {
		return err
	}
	if _, err = w.Write(meta); err != nil {
		return err
	}
	for i, key := range slices.Sorted(maps.Keys(refs)) {
		method := uint16(zip.Deflate)
		if strings.HasSuffix(key, ".zip") {
			method = zip.Store
		}
		dst, err := z.CreateHeader(&zip.FileHeader{Name: "objects/" + key, Method: method})
		if err != nil {
			return err
		}
		src, err := root.Open(key)
		if err != nil {
			return fmt.Errorf("对象 %d 缺失或无法读取", i+1)
		}
		err = copyChecked(dst, src, refs[key])
		src.Close()
		if err != nil {
			return fmt.Errorf("对象 %d 校验失败: %w", i+1, err)
		}
		if (i+1)%200 == 0 {
			fmt.Printf("objects %d/%d\n", i+1, len(refs))
		}
	}
	if err = z.Close(); err != nil {
		return err
	}
	if err = f.Sync(); err != nil {
		return err
	}
	stat, err := f.Stat()
	if err != nil {
		return err
	}
	zipfile, err := zip.NewReader(f, stat.Size())
	if err != nil {
		return err
	}
	if len(zipfile.File) != 1+len(refs) {
		return errors.New("压缩包条目不完整")
	}
	for i, entry := range zipfile.File {
		reader, err := entry.Open()
		if err != nil {
			return err
		}
		if i == 0 {
			data, e := io.ReadAll(reader)
			if e != nil || !bytes.Equal(data, meta) {
				err = errors.New("元数据回读失败")
			}
		} else {
			k := strings.TrimPrefix(entry.Name, "objects/")
			err = copyChecked(io.Discard, reader, refs[k])
			delete(refs, k)
		}
		reader.Close()
		if err != nil {
			return err
		}
	}
	if len(refs) > 0 {
		return errors.New("缺少对象")
	}
	fmt.Printf("OBJECTS_OK %d (%d MiB)\n", len(zipfile.File)-1, stat.Size()>>20)
	return nil
}
func run() error {
	if len(os.Args) == 3 && (os.Args[1] == "--verify" || os.Args[1] == "--cloud-import") {
		return importFile(os.Args[2], os.Args[1] == "--cloud-import")
	}
	if len(os.Args) != 1 {
		return errors.New("参数错误")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	b, err := snapshot(ctx)
	if err != nil {
		return err
	}
	root, err := os.OpenRoot(stable + "/testsets")
	if err != nil {
		return err
	}
	defer root.Close()
	home, err := os.UserHomeDir()
	if err != nil {
		return err
	}
	parent := filepath.Join(home, ".cache/myoj/lighthouse-bank")
	if err = os.MkdirAll(parent, 0700); err != nil {
		return err
	}
	dir, err := os.MkdirTemp(parent, revision[:12]+"-")
	if err != nil {
		return err
	}
	name := filepath.Join(dir, "bank.zip")
	f, err := os.OpenFile(name+".partial", os.O_CREATE|os.O_EXCL|os.O_RDWR, 0600)
	if err != nil {
		return err
	}
	defer os.Remove(name + ".partial")
	err = pack(f, root, b)
	closeErr := f.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	if err = os.Rename(name+".partial", name); err != nil {
		return err
	}
	fmt.Println("BANK_EXPORT_OK", name)
	return nil
}
func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
