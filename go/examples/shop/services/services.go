package services

import (
	"context"
	"strings"

	laravel "go.laravel.com"
	"go.laravel.com/config"
)

type Services struct {
	AdminPath string
}

func New(env *config.Env, app *laravel.App) Services {
	return Services{
		AdminPath: normalizeAdminPath(env.String("ADMIN_PATH", "")),
	}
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
