// Command admin-bootstrap initializes the first admin password and issues
// the initial batch of invitation codes.
package main

import (
	"context"
	"crypto/rand"
	"flag"
	"fmt"
	"os"
	"time"

	"github.com/google/uuid"

	"github.com/awdec/modern-oj/apps/api/internal/auth"
	"github.com/awdec/modern-oj/apps/api/internal/config"
	"github.com/awdec/modern-oj/apps/api/internal/store"
)

func main() {
	if err := run(); err != nil {
		fmt.Fprintf(os.Stderr, "admin-bootstrap: %v\n", err)
		os.Exit(1)
	}
}

func run() error {
	var (
		password     = flag.String("password", "", "initial admin password (defaults to OJ_ADMIN_PASSWORD env)")
		ifPending    = flag.Bool("if-pending", false, "no-op when admin is already ACTIVE")
		inviteCount  = flag.Int("invites", 3, "number of invitation codes to generate")
		inviteMaxUse = flag.Int("max-uses", 1, "max uses per invitation code (0 = unlimited)")
		inviteNote   = flag.String("note", "bootstrap invitation", "invitation code note")
	)
	flag.Parse()

	adminPassword := *password
	if adminPassword == "" {
		adminPassword = os.Getenv("OJ_ADMIN_PASSWORD")
	}

	cfg, err := config.Load()
	if err != nil {
		return fmt.Errorf("load config: %w", err)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	dataStore, err := store.NewPostgres(ctx, cfg.DatabaseURL)
	if err != nil {
		return fmt.Errorf("connect database: %w", err)
	}
	defer dataStore.Close()

	adminID := uuid.MustParse("00000000-0000-0000-0000-000000000001")
	admin, err := dataStore.GetUserByID(ctx, adminID)
	if err != nil {
		return fmt.Errorf("get admin user: %w", err)
	}

	if *ifPending && admin.Status == auth.StatusActive {
		fmt.Println("admin already active; skipping bootstrap")
		return nil
	}
	if adminPassword == "" {
		return fmt.Errorf("OJ_ADMIN_PASSWORD or --password is required")
	}
	if len(adminPassword) < 8 {
		return fmt.Errorf("admin password must be at least 8 characters")
	}

	passwordHash, err := auth.HashPassword(adminPassword)
	if err != nil {
		return fmt.Errorf("hash password: %w", err)
	}
	if err := dataStore.UpdateUserPassword(ctx, admin.ID, passwordHash); err != nil {
		return fmt.Errorf("update admin password: %w", err)
	}
	if err := dataStore.UpdateUserStatus(ctx, admin.ID, auth.StatusActive); err != nil {
		return fmt.Errorf("activate admin: %w", err)
	}
	fmt.Println("admin account activated")

	for i := 0; i < *inviteCount; i++ {
		code, err := generateInviteCode()
		if err != nil {
			return fmt.Errorf("generate invite code: %w", err)
		}
		inv, err := dataStore.CreateInvitation(ctx, store.CreateInvitationParams{
			Code:      code,
			Note:      *inviteNote,
			MaxUses:   int32(*inviteMaxUse),
			CreatedBy: &admin.ID,
		})
		if err != nil {
			return fmt.Errorf("create invitation: %w", err)
		}
		fmt.Printf("invitation code: %s (id=%s)\n", inv.Code, inv.ID)
	}

	return nil
}

func generateInviteCode() (string, error) {
	const charset = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
	const length = 12
	bytes := make([]byte, length)
	if _, err := rand.Read(bytes); err != nil {
		return "", err
	}
	for i, b := range bytes {
		bytes[i] = charset[int(b)%len(charset)]
	}
	return string(bytes), nil
}
