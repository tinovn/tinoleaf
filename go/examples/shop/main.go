package main

import (
	laravel "go.laravel.com"

	"github.com/tinovn/tinoleaf/go/examples/shop/bootstrap"
)

func main() {
	laravel.Run(bootstrap.Options())
}
