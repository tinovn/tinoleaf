package services

import (
	"context"
	"os"
	"strings"

	laravel "go.laravel.com"
	"go.laravel.com/config"
)

type Services struct {
	AdminPath string
	// PublicDemo: a panel lists shared accounts, so nobody may lock them or change their sign-in.
	PublicDemo bool
}

func New(env *config.Env, app *laravel.App) Services {
	return Services{
		AdminPath:  normalizeAdminPath(env.String("ADMIN_PATH", "")),
		PublicDemo: IsPublicDemo(env),
	}
}

// IsPublicDemo says whether DEMO_LOGINS or WAREHOUSE_DEMO_LOGINS lists shared accounts.
func IsPublicDemo(env *config.Env) bool {
	return strings.TrimSpace(env.String("DEMO_LOGINS", "")) != "" ||
		strings.TrimSpace(env.String("WAREHOUSE_DEMO_LOGINS", "")) != ""
}

// PublicDemoOf says whether the app is a public demo with shared accounts.
func PublicDemoOf(ctx context.Context) bool {
	svc := From(ctx)
	return svc != nil && svc.PublicDemo
}

func From(ctx context.Context) *Services {
	return laravel.ServicesOf[*Services](ctx)
}

// AdminPathOf returns the normalized admin panel path prefix (default "/admin", or "" when mounted at "/").
func AdminPathOf(ctx context.Context) string {
	if svc := From(ctx); svc != nil {
		return svc.AdminPath
	}
	return "/admin"
}

// AdminPathFromEnv returns the normalized ADMIN_PATH from process env (default "/admin"),
// used by synchronous URL builders that have no request context.
func AdminPathFromEnv() string {
	return normalizeAdminPath(os.Getenv("ADMIN_PATH"))
}

func normalizeAdminPath(raw string) string {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return "/admin"
	}
	trimmed := strings.TrimRight(raw, "/")
	if trimmed == "" {
		return ""
	}
	if !strings.HasPrefix(trimmed, "/") {
		return "/" + trimmed
	}
	return trimmed
}
