package seeders

import (
	"context"
	"fmt"
	"strings"
	"time"

	"go.laravel.com/date"
	"go.laravel.com/model"

	"github.com/tinovn/tinoleaf/go/examples/shop/models"
)

const customerCount = 150

var customerFamilies = [10]string{
	"Nguyễn", "Trần", "Lê", "Phạm", "Hoàng", "Phan", "Vũ", "Đặng", "Bùi", "Đỗ",
}

var customerGivens = [15]string{
	"Lan",
	"Anh Tú",
	"Khanh",
	"Bảo",
	"Thảo",
	"Vinh",
	"Minh Anh",
	"Quốc Bảo",
	"Thu Hương",
	"Gia Huy",
	"Ngọc Hân",
	"Đức Anh",
	"Mai Chi",
	"Thanh Tâm",
	"Hải Yến",
}

var designCustomers = [4]struct {
	name  string
	email string
}{
	{"Lan Nguyễn", "lan@example.vn"},
	{"Hoàng Tú", "tu.hoang@example.vn"},
	{"Mai Khanh", "khanh@example.vn"},
	{"Phương Thảo", "thao.p@example.vn"},
}

func foldASCII(name string) string {
	var out strings.Builder
	out.Grow(len(name))
	for _, ch := range name {
		var mapped rune
		switch ch {
		case 'á', 'à', 'ả', 'ã', 'ạ', 'ă', 'ắ', 'ằ', 'ẳ', 'ẵ', 'ặ', 'â', 'ấ', 'ầ', 'ẩ', 'ẫ', 'ậ',
			'Á', 'À', 'Ả', 'Ã', 'Ạ', 'Ă', 'Ắ', 'Ằ', 'Ẳ', 'Ẵ', 'Ặ', 'Â', 'Ấ', 'Ầ', 'Ẩ', 'Ẫ', 'Ậ':
			mapped = 'a'
		case 'é', 'è', 'ẻ', 'ẽ', 'ẹ', 'ê', 'ế', 'ề', 'ể', 'ễ', 'ệ',
			'É', 'È', 'Ẻ', 'Ẽ', 'Ẹ', 'Ê', 'Ế', 'Ề', 'Ể', 'Ễ', 'Ệ':
			mapped = 'e'
		case 'í', 'ì', 'ỉ', 'ĩ', 'ị', 'Í', 'Ì', 'Ỉ', 'Ĩ', 'Ị':
			mapped = 'i'
		case 'ó', 'ò', 'ỏ', 'õ', 'ọ', 'ô', 'ố', 'ồ', 'ổ', 'ỗ', 'ộ', 'ơ', 'ớ', 'ờ', 'ở', 'ỡ', 'ợ',
			'Ó', 'Ò', 'Ỏ', 'Õ', 'Ọ', 'Ô', 'Ố', 'Ồ', 'Ổ', 'Ỗ', 'Ộ', 'Ơ', 'Ớ', 'Ờ', 'Ở', 'Ỡ', 'Ợ':
			mapped = 'o'
		case 'ú', 'ù', 'ủ', 'ũ', 'ụ', 'ư', 'ứ', 'ừ', 'ử', 'ữ', 'ự',
			'Ú', 'Ù', 'Ủ', 'Ũ', 'Ụ', 'Ư', 'Ứ', 'Ừ', 'Ử', 'Ữ', 'Ự':
			mapped = 'u'
		case 'ý', 'ỳ', 'ỷ', 'ỹ', 'ỵ', 'Ý', 'Ỳ', 'Ỷ', 'Ỹ', 'Ỵ':
			mapped = 'y'
		case 'đ', 'Đ':
			mapped = 'd'
		default:
			switch {
			case ch >= 'A' && ch <= 'Z':
				mapped = ch + ('a' - 'A')
			case (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9'):
				mapped = ch
			default:
				continue
			}
		}
		out.WriteRune(mapped)
	}

	return out.String()
}

// customers seeds the fixed 150 Vietnamese customers with @example.vn emails and masked phones.
func customers(ctx context.Context) error {
	now := date.Now(ctx).UTC()
	rows := make([]models.Customer, customerCount)

	for i := range customerCount {
		var name, email string
		if i < len(designCustomers) {
			name = designCustomers[i].name
			email = designCustomers[i].email
		} else {
			family := customerFamilies[i%len(customerFamilies)]
			given := customerGivens[i/len(customerFamilies)]
			name = family + " " + given
			parts := strings.Fields(name)
			for j, part := range parts {
				parts[j] = foldASCII(part)
			}
			email = fmt.Sprintf("%s.%d@example.vn", strings.Join(parts, "."), i)
		}

		phone := fmt.Sprintf("09%02d *** %03d", (i*7)%100, (i*37)%1000)
		tier := "regular"
		switch i % 10 {
		case 0, 1:
			tier = "vip"
		case 2:
			tier = "new"
		}
		createdAt := now.Add(-time.Duration(i*20) * time.Hour)

		rows[i] = models.Customer{
			Name:      name,
			Email:     email,
			Phone:     new(phone),
			Tier:      tier,
			CreatedAt: createdAt,
			UpdatedAt: createdAt,
		}
	}

	return model.InsertMany(ctx, rows)
}
