<?php

declare(strict_types=1);

namespace Database\Seeders;

use App\Models\Customer;
use Illuminate\Database\Console\Seeds\WithoutModelEvents;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;

final class CustomerSeeder extends Seeder
{
    use WithoutModelEvents;

    private const int CUSTOMER_COUNT = 150;

    /**
     * @var list<string>
     */
    private const array CUSTOMER_FAMILIES = [
        'Nguyễn',
        'Trần',
        'Lê',
        'Phạm',
        'Hoàng',
        'Phan',
        'Vũ',
        'Đặng',
        'Bùi',
        'Đỗ',
    ];

    /**
     * @var list<string>
     */
    private const array CUSTOMER_GIVENS = [
        'Lan',
        'Anh Tú',
        'Khanh',
        'Bảo',
        'Thảo',
        'Vinh',
        'Minh Anh',
        'Quốc Bảo',
        'Thu Hương',
        'Gia Huy',
        'Ngọc Hân',
        'Đức Anh',
        'Mai Chi',
        'Thanh Tâm',
        'Hải Yến',
    ];

    /**
     * @var list<array{name: string, email: string}>
     */
    private const array DESIGN_CUSTOMERS = [
        ['name' => 'Lan Nguyễn', 'email' => 'lan@example.vn'],
        ['name' => 'Hoàng Tú', 'email' => 'tu.hoang@example.vn'],
        ['name' => 'Mai Khanh', 'email' => 'khanh@example.vn'],
        ['name' => 'Phương Thảo', 'email' => 'thao.p@example.vn'],
    ];

    /**
     * @var list<string>
     */
    private const array MOBILE_PREFIXES = ['090', '091', '093', '097', '098', '038', '070', '088'];

    /**
     * @var list<string>
     */
    private const array TAX_CODES = [
        '0100109106',
        '0101248141',
        '0300588569',
        '0301448733',
        '0400101556',
        '1800155847',
    ];

    /**
     * @var list<string>
     */
    private const array ID_PROVINCES = ['079', '001', '048', '092', '031', '075'];

    /**
     * @var array<string, string>
     */
    private const array VIETNAMESE_MAP = [
        'á' => 'a', 'à' => 'a', 'ả' => 'a', 'ã' => 'a', 'ạ' => 'a',
        'ă' => 'a', 'ắ' => 'a', 'ằ' => 'a', 'ẳ' => 'a', 'ẵ' => 'a', 'ặ' => 'a',
        'â' => 'a', 'ấ' => 'a', 'ầ' => 'a', 'ẩ' => 'a', 'ẫ' => 'a', 'ậ' => 'a',
        'Á' => 'a', 'À' => 'a', 'Ả' => 'a', 'Ã' => 'a', 'Ạ' => 'a',
        'Ă' => 'a', 'Ắ' => 'a', 'Ằ' => 'a', 'Ẳ' => 'a', 'Ẵ' => 'a', 'Ặ' => 'a',
        'Â' => 'a', 'Ấ' => 'a', 'Ầ' => 'a', 'Ẩ' => 'a', 'Ẫ' => 'a', 'Ậ' => 'a',
        'é' => 'e', 'è' => 'e', 'ẻ' => 'e', 'ẽ' => 'e', 'ẹ' => 'e',
        'ê' => 'e', 'ế' => 'e', 'ề' => 'e', 'ể' => 'e', 'ễ' => 'e', 'ệ' => 'e',
        'É' => 'e', 'È' => 'e', 'Ẻ' => 'e', 'Ẽ' => 'e', 'Ẹ' => 'e',
        'Ê' => 'e', 'Ế' => 'e', 'Ề' => 'e', 'Ể' => 'e', 'Ễ' => 'e', 'Ệ' => 'e',
        'í' => 'i', 'ì' => 'i', 'ỉ' => 'i', 'ĩ' => 'i', 'ị' => 'i',
        'Í' => 'i', 'Ì' => 'i', 'Ỉ' => 'i', 'Ĩ' => 'i', 'Ị' => 'i',
        'ó' => 'o', 'ò' => 'o', 'ỏ' => 'o', 'õ' => 'o', 'ọ' => 'o',
        'ô' => 'o', 'ố' => 'o', 'ồ' => 'o', 'ổ' => 'o', 'ỗ' => 'o', 'ộ' => 'o',
        'ơ' => 'o', 'ớ' => 'o', 'ờ' => 'o', 'ở' => 'o', 'ỡ' => 'o', 'ợ' => 'o',
        'Ó' => 'o', 'Ò' => 'o', 'Ỏ' => 'o', 'Õ' => 'o', 'Ọ' => 'o',
        'Ô' => 'o', 'Ố' => 'o', 'Ồ' => 'o', 'Ổ' => 'o', 'Ỗ' => 'o', 'Ộ' => 'o',
        'Ơ' => 'o', 'Ớ' => 'o', 'Ờ' => 'o', 'Ở' => 'o', 'Ỡ' => 'o', 'Ợ' => 'o',
        'ú' => 'u', 'ù' => 'u', 'ủ' => 'u', 'ũ' => 'u', 'ụ' => 'u',
        'ư' => 'u', 'ứ' => 'u', 'ừ' => 'u', 'ử' => 'u', 'ữ' => 'u', 'ự' => 'u',
        'Ú' => 'u', 'Ù' => 'u', 'Ủ' => 'u', 'Ũ' => 'u', 'Ụ' => 'u',
        'Ư' => 'u', 'Ứ' => 'u', 'Ừ' => 'u', 'Ử' => 'u', 'Ữ' => 'u', 'Ự' => 'u',
        'ý' => 'y', 'ỳ' => 'y', 'ỷ' => 'y', 'ỹ' => 'y', 'ỵ' => 'y',
        'Ý' => 'y', 'Ỳ' => 'y', 'Ỷ' => 'y', 'Ỹ' => 'y', 'Ỵ' => 'y',
        'đ' => 'd', 'Đ' => 'd',
    ];

    public function run(): void
    {
        $now = Carbon::now('UTC');
        $familyCount = count(self::CUSTOMER_FAMILIES);
        $designCount = count(self::DESIGN_CUSTOMERS);
        $rows = [];

        for ($i = 0; $i < self::CUSTOMER_COUNT; $i++) {
            if ($i < $designCount) {
                $name = self::DESIGN_CUSTOMERS[$i]['name'];
                $email = self::DESIGN_CUSTOMERS[$i]['email'];
            } else {
                $family = self::CUSTOMER_FAMILIES[$i % $familyCount];
                $given = self::CUSTOMER_GIVENS[intdiv($i, $familyCount)];
                $name = "{$family} {$given}";
                $parts = preg_split('/\s+/u', trim($name)) ?: [];
                $folded = array_map(self::foldAscii(...), $parts);
                $email = sprintf('%s.%d@example.vn', implode('.', $folded), $i);
            }

            $phone = sprintf(
                '%s%07d',
                self::MOBILE_PREFIXES[$i % count(self::MOBILE_PREFIXES)],
                1_234_500 + $i * 7919,
            );
            $taxCode = ($i % 3 === 0)
                ? self::TAX_CODES[intdiv($i, 3) % count(self::TAX_CODES)]
                : null;
            $idCard = ($i % 5 !== 4)
                ? sprintf(
                    '%s%d%02d%06d',
                    self::ID_PROVINCES[$i % count(self::ID_PROVINCES)],
                    2 + ($i % 2),
                    85 + ($i % 15),
                    100_234 + $i * 137,
                )
                : null;
            $tier = match ($i % 10) {
                0, 1 => 'vip',
                2 => 'new',
                default => 'regular',
            };
            $createdAt = $now->copy()->subHours($i * 20);

            $rows[] = [
                'name' => $name,
                'email' => $email,
                'phone' => $phone,
                'tax_code' => $taxCode,
                'id_card' => $idCard,
                'tier' => $tier,
                'created_at' => $createdAt,
                'updated_at' => $createdAt,
            ];
        }

        Customer::query()->upsert(
            $rows,
            ['email'],
            ['name', 'phone', 'tax_code', 'id_card', 'tier', 'created_at', 'updated_at'],
        );
    }

    private static function foldAscii(string $name): string
    {
        $mapped = strtr($name, self::VIETNAMESE_MAP);
        $lower = strtolower($mapped);

        return preg_replace('/[^a-z0-9]/', '', $lower) ?? '';
    }
}
