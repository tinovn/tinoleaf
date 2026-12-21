<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Tables;

use PHPUnit\Framework\TestCase;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Schema\TextColumn as SchemaTextColumn;
use Tinoleaf\Schema\ValidationError;
use Tinoleaf\Tables\Columns\BadgeColumn;
use Tinoleaf\Tables\Columns\ToggleColumn;
use Tinoleaf\Tables\CsvExport;
use Tinoleaf\Tables\CsvFormulaGuard;
use Tinoleaf\Tables\CsvImport;
use Tinoleaf\Tests\Support\JsonSchema;

final class CsvFormulaGuardTest extends TestCase
{
    public function test_parse_csv_keeps_quoted_cells_and_blank_lines(): void
    {
        $records = CsvFormulaGuard::parse("a,\"b, \"\"c\"\"\"\r\n\r\n\"d\ne\",\nf");
        $this->assertSame(
            [
                ['a', 'b, "c"'],
                [''],
                ["d\ne", ''],
                ['f'],
            ],
            $records,
        );

        // Supports CR-only and UTF-8 Vietnamese quoted cells.
        $this->assertSame(
            [
                ['Tên', 'Ghi chú'],
                ['Bánh, kem', "dòng 1\ndòng \"2\""],
            ],
            CsvFormulaGuard::parse("Tên,Ghi chú\r\"Bánh, kem\",\"dòng 1\ndòng \"\"2\"\"\""),
        );

        // Unclosed quote is rejected.
        $this->assertNull(CsvFormulaGuard::parse("a,\"b\nc"));
    }

    public function test_csv_defuse_leaves_plain_numbers_alone_and_encodes_records(): void
    {
        $cases = [
            ['=SUM(A1)', "'=SUM(A1)"],
            ["=cmd|'/C calc'!A0", "'=cmd|'/C calc'!A0"],
            ['  @cmd', "'  @cmd"],
            ['  =1+1', "'  =1+1"],
            ['+84903123214', "'+84903123214"],
            ["\tx", "'\tx"],
            ["\rx", "'\rx"],
            ['-', "'-"],
            ['-12.', "'-12."],
            ['-.5', "'-.5"],
            ['-1e5', "'-1e5"],
            ['-12.5', '-12.5'],
            ['  -12.5', '  -12.5'],
            ['-0', '-0'],
            ['100000', '100000'],
            ['Bánh kem', 'Bánh kem'],
            ['', ''],
        ];

        foreach ($cases as [$cell, $want]) {
            $this->assertSame($want, CsvFormulaGuard::defuse($cell), "defuse({$cell})");
        }

        $this->assertSame(
            "a,\"b,c\",\"d\"\"e\"\r\n",
            CsvFormulaGuard::encodeRecord(['a', 'b,c', 'd"e']),
        );

        $withBom = CsvFormulaGuard::withBom("a,b\r\n");
        $this->assertSame("\xEF\xBB\xBFa,b\r\n", $withBom);
        $this->assertSame($withBom, CsvFormulaGuard::withBom($withBom));
        $this->assertSame("a,b\r\n", CsvFormulaGuard::stripBom($withBom));
    }

    public function test_csv_builders_policy_template_and_cell_formatting(): void
    {
        $exp = CsvExport::make()
            ->filename('san-pham.csv')
            ->maxRows(5_000)
            ->canExport(static fn (object $u): bool => $u->admin);
        $exp->validate();
        JsonSchema::assert('CsvExportSpec', Json::encode($exp->toSchema()));
        $canExport = $exp->getCanExport();
        $this->assertIsCallable($canExport);
        $this->assertTrue($canExport((object) ['admin' => true]));
        $this->assertFalse($canExport((object) ['admin' => false]));

        $imp = CsvImport::make()
            ->maxRows(3)
            ->maxKb(1)
            ->canImport(static fn (object $u): bool => $u->admin)
            ->column('name', 'Tên sản phẩm', true)
            ->column('sku', 'Mã', true)
            ->column('category_id', 'Danh mục', true)
            ->column('price', 'Giá', true)
            ->column('visible', 'Hiện', false);
        $imp->validate();
        $spec = $imp->toSchema();
        JsonSchema::assert('CsvImportSpec', Json::encode($spec));

        $this->assertSame(
            "\xEF\xBB\xBFTên sản phẩm,Mã,Danh mục,Giá,Hiện\r\n",
            CsvFormulaGuard::template($spec),
        );

        $formulaLabelImport = CsvImport::make()
            ->canImport(static fn (): bool => true)
            ->column('note', '=Ghi chú', false);
        $this->assertSame(
            "\xEF\xBB\xBF'=Ghi chú\r\n",
            CsvFormulaGuard::template($formulaLabelImport->toSchema()),
        );

        $textCol = new SchemaTextColumn(name: 'name', label: 'Sản phẩm');
        $toggleCol = ToggleColumn::make('visible')->label('Hiện');
        $badgeCol = BadgeColumn::make('status')
            ->label('Trạng thái')
            ->option('paid', 'Đã thanh toán', Color::Success)
            ->option('formula', '=Nguy hiểm', Color::Danger);

        $this->assertSame('', CsvFormulaGuard::formatCell(Locale::Vi, $textCol, null));
        $this->assertSame("'+84903123214", CsvFormulaGuard::formatCell(Locale::Vi, $textCol, '+84903123214'));
        $this->assertSame('-12.5', CsvFormulaGuard::formatCell(Locale::Vi, $textCol, -12.5));
        $this->assertSame('100000', CsvFormulaGuard::formatCell(Locale::Vi, $textCol, 100_000));
        $this->assertSame('Có', CsvFormulaGuard::formatCell(Locale::Vi, $toggleCol, true));
        $this->assertSame('Không', CsvFormulaGuard::formatCell(Locale::Vi, $toggleCol, false));
        $this->assertSame('Yes', CsvFormulaGuard::formatCell(Locale::En, $toggleCol, true));
        $this->assertSame('No', CsvFormulaGuard::formatCell(Locale::En, $toggleCol, false));
        $this->assertSame('Đã thanh toán', CsvFormulaGuard::formatCell(Locale::Vi, $badgeCol, 'paid'));
        $this->assertSame("'=Nguy hiểm", CsvFormulaGuard::formatCell(Locale::Vi, $badgeCol, 'formula'));
        $this->assertSame('Ghi chữ, Nến', CsvFormulaGuard::formatCell(Locale::Vi, $textCol, ['Ghi chữ', null, 'Nến']));
    }

    public function test_read_rows_parses_utf8_bom_matches_headers_and_preserves_spreadsheet_line_numbers(): void
    {
        $spec = CsvImport::make()
            ->maxRows(3)
            ->canImport(static fn (): bool => true)
            ->column('name', 'Tên sản phẩm', true)
            ->column('sku', 'Mã', true)
            ->column('price', 'Giá', true)
            ->column('visible', 'Hiện', false)
            ->toSchema();

        $csv = "\xEF\xBB\xBFTên sản phẩm,,MÃ,price,Hiện\r\n"
            ."  Bánh dâu  ,bỏ qua,DAU,120000,1\r\n"
            .",,,,\r\n"
            ."\"Bánh cam, sữa\",,CAM,90000,\r\n";

        $parsed = CsvFormulaGuard::readRows($spec, $csv, Locale::Vi);
        $this->assertNull($parsed['error']);
        $this->assertSame(
            [
                [
                    'line' => 2,
                    'cells' => [
                        'name' => 'Bánh dâu',
                        'sku' => 'DAU',
                        'price' => '120000',
                        'visible' => '1',
                    ],
                ],
                [
                    'line' => 4,
                    'cells' => [
                        'name' => 'Bánh cam, sữa',
                        'sku' => 'CAM',
                        'price' => '90000',
                    ],
                ],
            ],
            $parsed['rows'],
        );
    }

    public function test_read_rows_rejects_invalid_utf8_malformed_csv_bad_headers_and_excess_rows(): void
    {
        $spec = CsvImport::make()
            ->maxRows(3)
            ->canImport(static fn (): bool => true)
            ->column('name', 'Tên sản phẩm', true)
            ->column('sku', 'Mã', true)
            ->column('category_id', 'Danh mục', true)
            ->column('price', 'Giá', true)
            ->column('visible', 'Hiện', false)
            ->toSchema();

        $notUtf8 = CsvFormulaGuard::readRows($spec, "\xFF\xFE\x00", Locale::Vi);
        $this->assertSame('Tệp phải là văn bản UTF-8. Trong Excel, chọn lưu dạng CSV UTF-8.', $notUtf8['error']);
        $this->assertSame(
            'The file must be UTF-8 text. In Excel, save it as CSV UTF-8.',
            CsvFormulaGuard::readRows($spec, "\xFF\xFE\x00", Locale::En)['error'],
        );

        $malformed = CsvFormulaGuard::readRows($spec, "name,sku,category_id,price\n\"unclosed,1,1,1", Locale::Vi);
        $this->assertSame('Tệp CSV sai định dạng: có ô mở dấu ngoặc kép mà không đóng.', $malformed['error']);

        $empty = CsvFormulaGuard::readRows($spec, '', Locale::Vi);
        $this->assertSame('Tệp không có dòng dữ liệu nào dưới dòng tiêu đề.', $empty['error']);

        $blankDataOnly = CsvFormulaGuard::readRows($spec, "name,sku,category_id,price\r\n,,,\r\n", Locale::Vi);
        $this->assertSame('Tệp không có dòng dữ liệu nào dưới dòng tiêu đề.', $blankDataOnly['error']);

        $unknown = CsvFormulaGuard::readRows($spec, "name,colour\nBánh,đỏ\n", Locale::Vi);
        $this->assertSame('Cột "colour" không có trong tệp mẫu.', $unknown['error']);

        $duplicate = CsvFormulaGuard::readRows($spec, "name,Tên sản phẩm,sku,category_id,price\nA,B,1,1,1\n", Locale::Vi);
        $this->assertSame('Cột "Tên sản phẩm" xuất hiện hai lần.', $duplicate['error']);

        $missing = CsvFormulaGuard::readRows($spec, "name,sku,category_id\nBánh,B1,1\n", Locale::Vi);
        $this->assertSame('Thiếu cột "Giá".', $missing['error']);

        $tooMany = CsvFormulaGuard::readRows(
            $spec,
            "name,sku,category_id,price\na,1,1,1\nb,2,1,1\nc,3,1,1\nd,4,1,1\n",
            Locale::Vi,
        );
        $this->assertSame('Tệp có hơn 3 dòng dữ liệu. Chia nhỏ tệp rồi nhập từng phần.', $tooMany['error']);

        $validationError = new ValidationError(
            message: 'The given data was invalid.',
            errors: ['file' => [(string) $tooMany['error']]],
        );
        JsonSchema::assert('ValidationError', Json::encode($validationError));
    }
}
