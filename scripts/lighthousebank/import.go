package main

import (
	"archive/zip"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"strings"
	"time"

	"github.com/awdec/modern-oj/db/migrations"
	"github.com/awdec/modern-oj/internal/objstore"
	"github.com/jackc/pgx/v5/pgconn"
	_ "github.com/jackc/pgx/v5/stdlib"
)

func checkArchive(z *zip.Reader) (bank, map[string]object, error) {
	var b bank
	bad := errors.New("题库格式、版本或对象清单异常")
	if len(z.File) < 2 || z.File[0].Name != "bank.json" {
		return b, nil, bad
	}
	r, err := z.File[0].Open()
	if err != nil {
		return b, nil, err
	}
	data, err := io.ReadAll(r)
	r.Close()
	if err != nil || json.Unmarshal(data, &b) != nil || b.Revision != revision || len(b.Tables) != len(tables) {
		return b, nil, bad
	}
	for _, t := range tables {
		var rows []json.RawMessage
		if json.Unmarshal(b.Tables[t.name], &rows) != nil || rows == nil || t.name == "problems" && len(rows) == 0 {
			return b, nil, bad
		}
		fmt.Println(t.name, len(rows))
	}
	refs, err := b.objects()
	if err != nil || len(refs) != len(z.File)-1 {
		return b, nil, bad
	}
	seen := map[string]bool{}
	for i, f := range z.File[1:] {
		key, ok := strings.CutPrefix(f.Name, "objects/")
		v, found := refs[key]
		if !ok || !found || seen[key] {
			return b, nil, bad
		}
		seen[key] = true
		src, err := f.Open()
		if err != nil {
			return b, nil, err
		}
		err = copyChecked(io.Discard, src, v)
		src.Close()
		if err != nil {
			return b, nil, fmt.Errorf("对象 %d 校验失败", i+1)
		}
	}
	fmt.Println("BANK_CHECK_OK", len(refs))
	return b, refs, nil
}

func syncOne(ctx context.Context, s objstore.Store, f *zip.File, v object) error {
	key := strings.TrimPrefix(f.Name, "objects/")
	r, err := s.Get(ctx, key)
	if errors.Is(err, objstore.ErrNotFound) {
		src, e := f.Open()
		if e != nil {
			return e
		}
		e = s.Put(ctx, objstore.PutInput{Key: key, Body: src, Size: int64(f.UncompressedSize64), SHA256: v.Digest})
		src.Close()
		if e != nil {
			return errors.New("COS 写入失败")
		}
		r, err = s.Get(ctx, key)
	}
	if err != nil {
		return errors.New("COS 读取失败，未尝试覆盖")
	}
	defer r.Close()
	if copyChecked(io.Discard, r, v) != nil {
		return errors.New("COS 内容校验失败，停止")
	}
	return nil
}

func restore(ctx context.Context, db *sql.DB, b bank) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err = tx.ExecContext(ctx, "SET LOCAL TIME ZONE 'UTC'"); err != nil {
		return err
	}
	if _, err = tx.ExecContext(ctx, `LOCK TABLE problems,problem_versions,test_sets,test_case_manifests,problem_tags,test_cases,users,submissions IN ACCESS EXCLUSIVE MODE`); err != nil {
		return err
	}
	var ok bool
	err = tx.QueryRowContext(ctx, `SELECT
 (select max(version_id) from goose_db_version where is_applied)=13 and
 (select count(*) from users)=1 and exists(select from users where id='00000000-0000-0000-0000-000000000001' and status='PENDING_BOOTSTRAP') and
 not exists(select from submissions) and
 (select array_agg(code order by code) from problems)=ARRAY['P1001','P1002','P1003','P1004','P1005','P1006','P1007','P1008'] and
 (select count(*) from test_sets)=8 and not exists(select from test_sets where status<>'VALIDATING')`).Scan(&ok)
	if err != nil || !ok {
		return errors.New("初始种子检查失败")
	}
	for _, q := range []string{"delete from problems", "delete from problem_tags"} {
		if _, err = tx.ExecContext(ctx, q); err != nil {
			return err
		}
	}
	for _, t := range tables {
		src := "$1::jsonb"
		if t.name == "problems" {
			src = "(select jsonb_agg(x - 'active_version_id' - 'active_testset_id') from jsonb_array_elements($1::jsonb) as a(x))"
		}
		q := fmt.Sprintf("insert into %s select * from jsonb_populate_recordset(null::%s,%s)", t.name, t.name, src)
		if _, err = tx.ExecContext(ctx, q, string(b.Tables[t.name])); err != nil {
			return fmt.Errorf("%s: %w", t.name, err)
		}
	}
	if _, err = tx.ExecContext(ctx, `update problems p set active_version_id=r.active_version_id,active_testset_id=r.active_testset_id
 from jsonb_populate_recordset(null::problems,$1::jsonb) r where p.id=r.id`, string(b.Tables["problems"])); err != nil {
		return err
	}
	for _, t := range tables {
		q := fmt.Sprintf(`select coalesce(jsonb_agg(r order by %s),'[]'::jsonb)=$1::jsonb from %s r`, t.order, t.name)
		if err = tx.QueryRowContext(ctx, q, string(b.Tables[t.name])).Scan(&ok); err != nil || !ok {
			return fmt.Errorf("%s 导入回读失败", t.name)
		}
	}
	for _, name := range []string{"problems", "test_cases"} {
		if _, err = tx.ExecContext(ctx, fmt.Sprintf("select setval(pg_get_serial_sequence('%s','id'),coalesce(max(id),1),count(*)>0) from %s", name, name)); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func cloud(ctx context.Context, z *zip.Reader, b bank, refs map[string]object) error {
	cfg, err := objstore.ConfigFromEnv()
	if err != nil || os.Getenv("APP_ENV") != "production" || cfg.Driver != "s3" || cfg.S3Endpoint != "https://cos.ap-shanghai.myqcloud.com" || cfg.S3Bucket != "myoj-private-1572349595" || cfg.S3Region != "ap-shanghai" {
		return errors.New("目标环境或 COS 不匹配")
	}
	store, err := objstore.New(cfg)
	if err != nil {
		return errors.New("COS 配置无效")
	}
	db, err := sql.Open("pgx", os.Getenv("DATABASE_URL"))
	if err != nil {
		return errors.New("数据库配置错误")
	}
	defer db.Close()
	db.SetMaxOpenConns(1)
	var ok bool
	err = db.QueryRowContext(ctx, `select current_database()='modern_oj' and current_user='oj_migrator' and current_schema()='public'
 and not exists(select from pg_tables where schemaname='public') and pg_try_advisory_lock(7823401)`).Scan(&ok)
	if err != nil || !ok {
		return errors.New("目标库非空、连接异常或正在导入，停止")
	}
	fmt.Println("EMPTY_DB_OK")
	for i, f := range z.File[1:] {
		if err = syncOne(ctx, store, f, refs[strings.TrimPrefix(f.Name, "objects/")]); err != nil {
			return fmt.Errorf("对象 %d: %w", i+1, err)
		}
		if (i+1)%100 == 0 {
			fmt.Printf("COS %d/%d\n", i+1, len(refs))
		}
	}
	fmt.Println("COS_VERIFIED", len(refs))
	if err = db.QueryRowContext(ctx, "select not exists(select from pg_tables where schemaname='public')").Scan(&ok); err != nil || !ok {
		return errors.New("目标库状态变化")
	}
	db.SetMaxOpenConns(4)
	if err = migrations.Up(db); err != nil {
		return errors.New("建表失败，请检查迁移状态")
	}
	fmt.Println("SCHEMA_OK")
	if err = restore(ctx, db, b); err != nil {
		var pg *pgconn.PgError
		if errors.As(err, &pg) {
			return fmt.Errorf("导入失败 SQLSTATE %s table=%s constraint=%s", pg.Code, pg.TableName, pg.ConstraintName)
		}
		return fmt.Errorf("导入未确认: %w", err)
	}
	fmt.Println("BANK_IMPORT_OK", len(refs))
	return nil
}
func importFile(file string, apply bool) error {
	z, err := zip.OpenReader(file)
	if err != nil {
		return err
	}
	defer z.Close()
	b, refs, err := checkArchive(&z.Reader)
	if err != nil || !apply {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Hour)
	defer cancel()
	return cloud(ctx, &z.Reader, b, refs)
}
