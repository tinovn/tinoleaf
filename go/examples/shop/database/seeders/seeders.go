package seeders

import (
	"context"

	laravel "go.laravel.com"

	"github.com/tinovn/tinoleaf/go/examples/shop/database/factories"
	"github.com/tinovn/tinoleaf/go/examples/shop/models"
)

// All lists the application's seeders run by db:seed.
var All = []laravel.Seeder{
	{Name: "database", Run: database, WithoutEvents: true},
	{Name: "catalog", Run: catalog, WithoutEvents: true},
	{Name: "customers", Run: customers, WithoutEvents: true},
	{Name: "orders", Run: orders, WithoutEvents: true},
}

func database(ctx context.Context) error {
	// _, err := factories.User.CreateMany(ctx, 10)

	if _, err := factories.User.Create(ctx, func(user *models.User) {
		user.Name = "Test User"
		user.Email = "test@example.com"
	}); err != nil {
		return err
	}
	if err := laravel.CallSeeder(ctx, "catalog"); err != nil {
		return err
	}
	if err := laravel.CallSeeder(ctx, "customers"); err != nil {
		return err
	}

	return laravel.CallSeeder(ctx, "orders")
}
