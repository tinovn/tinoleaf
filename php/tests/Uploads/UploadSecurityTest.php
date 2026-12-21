<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Uploads;

use InvalidArgumentException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Tinoleaf\Forms\Components\FileUpload;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Uploads\UploadSecurity;

final class UploadSecurityTest extends TestCase
{
    public function test_only_types_read_from_bytes_and_never_scripts_are_accepted(): void
    {
        foreach (UploadSecurity::KNOWN_TYPES as $mime => $ext) {
            $this->assertNull(UploadSecurity::refusedReason($mime), $mime);
            $this->assertSame($ext, UploadSecurity::extensionForMime($mime));
            $this->assertSame($mime, UploadSecurity::mimeFromPath("products/ab12.{$ext}"));
        }

        foreach (UploadSecurity::REFUSED_TYPES as $refused) {
            $why = UploadSecurity::refusedReason($refused);
            $this->assertNotNull($why, $refused);
            $this->assertStringContainsString('never accepted', $why);
            $this->assertNull(UploadSecurity::extensionForMime($refused));
        }

        foreach (['text/csv', 'text/plain', 'application/octet-stream', 'image/bmp'] as $unknown) {
            $why = UploadSecurity::refusedReason($unknown);
            $this->assertNotNull($why, $unknown);
            $this->assertStringContainsString('cannot be recognised', $why);
        }

        $this->assertSame('image/webp', UploadSecurity::mimeFromPath('products/ab12.webp'));
        $this->assertNull(UploadSecurity::mimeFromPath('products/ab12.svg'));
        $this->assertNull(UploadSecurity::mimeFromPath('products/ab12.PNG'));
        $this->assertNull(UploadSecurity::mimeFromPath('products/no-extension'));

        $this->assertTrue(UploadSecurity::isShownInline('image/gif'));
        $this->assertTrue(UploadSecurity::isShownInline('image/jpeg'));
        $this->assertTrue(UploadSecurity::isShownInline('image/png'));
        $this->assertTrue(UploadSecurity::isShownInline('image/webp'));
        $this->assertFalse(UploadSecurity::isShownInline('application/pdf'));
        $this->assertFalse(UploadSecurity::isShownInline('image/svg+xml'));

        $this->assertTrue(UploadSecurity::isAcceptedMime('image/png', ['image/png', 'application/pdf'], image: true));
        $this->assertFalse(UploadSecurity::isAcceptedMime('application/pdf', ['image/png', 'application/pdf'], image: true));
        $this->assertTrue(UploadSecurity::isAcceptedMime('application/pdf', ['application/pdf'], image: false));
        $this->assertFalse(UploadSecurity::isAcceptedMime('image/svg+xml', ['image/svg+xml'], image: false));
    }

    public function test_directories_stay_inside_the_disk(): void
    {
        foreach (['products', 'shop/products-2026', 'a_b/c', 'tinoleaf/albums/cover'] as $ok) {
            $this->assertTrue(UploadSecurity::isValidDirectory($ok), "expected valid directory: {$ok}");
        }

        foreach (['', '/products', 'products/', '../etc', 'a/../b', './a', 'a/./b', 'a//b', 'Products', 'a b', 'a\\b', "products\n"] as $bad) {
            $this->assertFalse(UploadSecurity::isValidDirectory($bad), "expected refused directory: {$bad}");
        }
    }

    public function test_image_sizes_come_from_headers_and_enforce_bounds(): void
    {
        $png = $this->pngHeader(640, 480);
        $gif89 = "GIF89a\x20\x03\x58\x02";
        $gif87 = "GIF87a\x40\x01\xF0\x00";
        $jpeg = "\xFF\xD8\xFF\xE0\x00\x04\x00\x00\xFF\xFF\xFF\xC0\x00\x11\x08\x01\xE0\x02\x80";
        $jpegWithRst = "\xFF\xD8\xFF\xD0\xFF\x01\xFF\xC2\x00\x11\x08\x01\x2C\x01\x90";

        // WebP VP8X (640x480: width-1 = 0x00027F, height-1 = 0x0001DF).
        $vp8x = "RIFF\x00\x00\x00\x00WEBPVP8X\x0A\x00\x00\x00\x00\x00\x00\x00\x7F\x02\x00\xDF\x01\x00";
        // WebP VP8 lossy (640x480, upper scale bits set to verify 0x3FFF mask).
        $vp8 = "RIFF\x00\x00\x00\x00WEBPVP8 \x10\x00\x00\x00\x00\x00\x00\x9D\x01\x2A"
            .pack('vv', 640 | 0x4000, 480 | 0x8000);
        // WebP VP8L lossless (640x480: (639) | (479 << 14)).
        $vp8l = "RIFF\x00\x00\x00\x00WEBPVP8L\x05\x00\x00\x00\x2F"
            .pack('V', 639 | (479 << 14));

        $this->assertSame([640, 480], UploadSecurity::imageSize('image/png', $png));
        $this->assertSame([800, 600], UploadSecurity::imageSize('image/gif', $gif89));
        $this->assertSame([320, 240], UploadSecurity::imageSize('image/gif', $gif87));
        $this->assertSame([640, 480], UploadSecurity::imageSize('image/jpeg', $jpeg));
        $this->assertSame([400, 300], UploadSecurity::imageSize('image/jpeg', $jpegWithRst));
        $this->assertSame([640, 480], UploadSecurity::imageSize('image/webp', $vp8x));
        $this->assertSame([640, 480], UploadSecurity::imageSize('image/webp', $vp8));
        $this->assertSame([640, 480], UploadSecurity::imageSize('image/webp', $vp8l));

        // Corrupt, truncated, zero-dimension, and non-image cases.
        $this->assertNull(UploadSecurity::imageSize('image/png', "\x89PNG\r\n\x1a\n"));
        $this->assertNull(UploadSecurity::imageSize('image/png', $this->pngHeader(0, 480)));
        $this->assertNull(UploadSecurity::imageSize('image/gif', 'GIF89a'));
        $this->assertNull(UploadSecurity::imageSize('image/jpeg', "\xFF\xD8\xFF\xD9"));
        $this->assertNull(UploadSecurity::imageSize('image/jpeg', "\xFF\xD8\xFF\xDA\x00\x08\x00\x00\x00\x00\x00\x00"));
        $this->assertNull(UploadSecurity::imageSize('image/webp', "RIFF\x00\x00\x00\x00WEBPXXXX\x00\x00\x00\x00"));
        $this->assertNull(UploadSecurity::imageSize('application/pdf', '%PDF-1.4'));

        // Bounds check: 1..=8192 px.
        $this->assertTrue(UploadSecurity::isValidImageSize('image/png', $this->pngHeader(1, 1)));
        $this->assertTrue(UploadSecurity::isValidImageSize('image/png', $this->pngHeader(8_192, 8_192)));
        $this->assertFalse(UploadSecurity::isValidImageSize('image/png', $this->pngHeader(8_193, 10)));
        $this->assertFalse(UploadSecurity::isValidImageSize('image/png', $this->pngHeader(10, 8_193)));
        $this->assertFalse(UploadSecurity::isValidImageSize('image/png', $this->pngHeader(0, 100)));
        $this->assertFalse(UploadSecurity::isValidImageSize('application/pdf', '%PDF-1.4'));
    }

    public function test_magic_bytes_recognise_all_nine_allowed_formats_and_zip_edge_cases(): void
    {
        $docxMime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
        $xlsxMime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
        $pptxMime = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

        $this->assertSame('image/png', UploadSecurity::detectMime($this->pngHeader(16, 16)));
        $this->assertSame('image/jpeg', UploadSecurity::detectMime("\xFF\xD8\xFF\xE0\x00\x10JFIF"));
        $this->assertSame('image/gif', UploadSecurity::detectMime("GIF87a\x01\x00\x01\x00"));
        $this->assertSame('image/gif', UploadSecurity::detectMime("GIF89a\x01\x00\x01\x00"));
        $this->assertSame('image/webp', UploadSecurity::detectMime("RIFF\x18\x00\x00\x00WEBPVP8X\x0A\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00"));
        $this->assertSame('application/pdf', UploadSecurity::detectMime("%PDF-1.7\n1 0 obj << >> endobj\n%%EOF\n"));

        // Empty ZIP (22-byte EOCD) and regular ZIP.
        $emptyZip = "PK\x05\x06".str_repeat("\x00", 18);
        $this->assertSame('application/zip', UploadSecurity::detectMime($emptyZip));
        $plainZip = $this->buildZip(['readme.txt' => 'hello', 'data/items.json' => '[]']);
        $this->assertSame('application/zip', UploadSecurity::detectMime($plainZip));

        // Regular ZIP where word/ appears after a non-OOXML first entry must stay application/zip (Go TestZeroZip).
        $nonOoxmlWithWordDir = $this->buildZip(['foo' => '', 'word/' => '']);
        $this->assertSame('application/zip', UploadSecurity::detectMime($nonOoxmlWithWordDir));

        // OOXML packages: standard [Content_Types].xml, customXml/, docProps/, and 16th-entry ppt/ (Go TestZeroZip).
        $docx = $this->buildZip([
            '[Content_Types].xml' => '<Types/>',
            '_rels/.rels' => '<Relationships/>',
            'word/document.xml' => '<w:document/>',
        ]);
        $this->assertSame($docxMime, UploadSecurity::detectMime($docx));
        $this->assertSame($docxMime, UploadSecurity::detectMime($this->buildZip([
            'customXml/' => '',
            '1' => '',
            '2' => '',
            '3' => '',
            '4' => '',
            '5' => '',
            'word/media' => '',
        ])));

        $xlsx = $this->buildZip([
            'docProps/custom.xml' => '<Properties/>',
            'xl/workbook.xml' => '<workbook/>',
        ]);
        $this->assertSame($xlsxMime, UploadSecurity::detectMime($xlsx));

        $pptxEntries = [
            '[Content_Types].xml' => '',
            '_rels/.rels' => '',
            'customXml/_rels/item1.xml' => '',
            'customXml/_rels/item2.xml.rels' => '',
            'customXml/_rels/item3.xml.rels' => '',
            'customXml/_rels/item4.xml.rels' => '',
            'customXml/item1.xml' => '',
            'customXml/item2.xml' => '',
            'customXml/item3.xml' => '',
            'customXml/itemProps1.xml' => '',
            'customXml/itemProps2.xml' => '',
            'customXml/itemProps3.xml' => '',
            'docProps/app.xml' => '',
            'docProps/core.xml' => '',
            'docProps/custom.xml' => '',
            'ppt/_rels/presentation.xml.rel' => '',
        ];
        $this->assertSame($pptxMime, UploadSecurity::detectMime($this->buildZip($pptxEntries)));

        // Go #400: an uncompressed .docx stored inside a regular .zip must stay application/zip.
        $nestedZip = $this->buildZip(['file0' => $docx, 'file1' => $xlsx]);
        $this->assertSame('application/zip', UploadSecurity::detectMime($nestedZip));

        // Streamed local headers (bit 3 data descriptor, no EOCD) for truncated header slices.
        $streamedDocxHeader = $this->localHeader('customXml/', '', streamed: true)
            .'streamed-bytes'
            .$this->localHeader('word/document.xml', '<w:document/>', streamed: true);
        $this->assertSame($docxMime, UploadSecurity::detectMime($streamedDocxHeader));

        // File-based detection.
        $tmpFile = tempnam(sys_get_temp_dir(), 'tinoleaf_magic_');
        $this->assertIsString($tmpFile);
        try {
            file_put_contents($tmpFile, $xlsx);
            $this->assertSame($xlsxMime, UploadSecurity::detectMimeFromFile($tmpFile));
        } finally {
            @unlink($tmpFile);
        }
        $this->assertNull(UploadSecurity::detectMimeFromFile($tmpFile.'_missing'));
    }

    /** @return iterable<string, array{string}> */
    public static function refusedPayloadCases(): iterable
    {
        $self = new self('refusedPayloadCases');

        yield 'svg script' => ['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'];
        yield 'xml with svg' => ['<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg"/>'];
        yield 'bom svg' => ["\xEF\xBB\xBF<svg xmlns=\"http://www.w3.org/2000/svg\"/>"];
        yield 'html doctype' => ['<!DOCTYPE html><html><body><script>alert(1)</script></body></html>'];
        yield 'html script tag' => ['<script>fetch("/admin/_me")</script>'];
        yield 'xhtml' => ['<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"></html>'];
        yield 'php code' => ['<?php system($_GET["cmd"]);'];
        yield 'php short echo' => ['<?= phpinfo(); ?>'];
        yield 'javascript' => ['export default function pwn() { alert(document.cookie); }'];
        yield 'shell script' => ["#!/bin/sh\nid\n"];
        yield 'windows pe exe' => ["MZ\x90\x00\x03\x00\x00\x00\x04\x00\x00\x00\xFF\xFF"];
        yield 'linux elf binary' => ["\x7FELF\x02\x01\x01\x00\x00\x00\x00\x00\x00\x00\x00\x00"];
        yield 'macos mach-o binary' => ["\xCF\xFA\xED\xFE\x0C\x00\x00\x01\x00\x00\x00\x00"];
        yield 'legacy ole doc' => ["\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1".str_repeat("\x00", 64)];
        yield 'html-pdf polyglot' => ["<html><script>alert(1)</script></html>\n%PDF-1.4\n%%EOF\n"];
        yield 'html-zip polyglot' => ['<html></html>'.$self->buildZip(['readme.txt' => 'ok'])];
        yield 'truncated pk0304' => ["PK\x03\x04short"];
        yield 'truncated pk0506' => ["PK\x05\x06short"];
        yield 'java jar manifest' => [$self->buildZip(['META-INF/MANIFEST.MF' => 'Manifest-Version: 1.0'])];
        yield 'java jar dir' => [$self->buildZip(['META-INF/' => '', 'App.class' => ''])];
        yield 'executable jar 0xCAFE' => [$self->localHeader('App.class', '', extra: "\xFE\xCA\x00\x00")];
        yield 'android apk' => [$self->buildZip(['classes.dex' => 'dex', 'AndroidManifest.xml' => ''])];
        yield 'epub container' => [$self->buildZip(['mimetype' => 'application/epub+zip', 'META-INF/container.xml' => ''])];
        yield 'opendocument odt' => [$self->buildZip(['mimetype' => 'application/vnd.oasis.opendocument.text'])];
        yield 'visio vsdx' => [$self->buildZip(['[Content_Types].xml' => '', 'visio/document.xml' => ''])];
        yield 'kmz archive' => [$self->buildZip(['doc.kml' => '<kml/>'])];
        yield 'macro docm disguised as docx' => [$self->buildZip([
            '[Content_Types].xml' => '<Types/>',
            'word/document.xml' => '<w:document/>',
            'word/vbaProject.bin' => 'macro',
        ])];
        yield 'macro xlsm disguised as xlsx' => [$self->buildZip([
            '[Content_Types].xml' => '<Types/>',
            'xl/workbook.xml' => '<workbook/>',
            'xl/vbaProject.bin' => 'macro',
        ])];
        yield 'macro pptm disguised as pptx' => [$self->buildZip([
            '[Content_Types].xml' => '<Types/>',
            'ppt/presentation.xml' => '<p:presentation/>',
            'ppt/vbaProject.bin' => 'macro',
        ])];
    }

    #[DataProvider('refusedPayloadCases')]
    public function test_magic_bytes_block_scripts_polyglots_executables_and_disguised_containers(string $payload): void
    {
        $this->assertNull(UploadSecurity::detectMime($payload));
    }

    public function test_staged_ids_stored_filenames_and_owned_paths(): void
    {
        $stagedA = UploadSecurity::generateStagedId();
        $stagedB = UploadSecurity::generateStagedId();
        $this->assertNotSame($stagedA, $stagedB);
        $this->assertTrue(UploadSecurity::isValidStagedId($stagedA));
        $this->assertSame('tinoleaf-staging/'.$stagedA, UploadSecurity::stagedPath($stagedA));
        $this->assertSame('tinoleaf-staging/'.$stagedA.'.json', UploadSecurity::stagedNotePath($stagedA));

        foreach (['', str_repeat('a', 31), str_repeat('a', 33), str_repeat('a', 31).'/', '../'.str_repeat('a', 29), str_repeat('a', 32)."\n"] as $badId) {
            $this->assertFalse(UploadSecurity::isValidStagedId($badId));
        }

        $stem = UploadSecurity::generateStoredStem();
        $this->assertTrue(UploadSecurity::isValidStoredStem($stem));
        $this->assertFalse(UploadSecurity::isValidStoredStem(str_repeat('A', 39)));
        $this->assertFalse(UploadSecurity::isValidStoredStem(str_repeat('A', 41)));

        foreach (UploadSecurity::KNOWN_TYPES as $mime => $ext) {
            $storedPath = UploadSecurity::generateStoredPath('albums/scans', $mime);
            $this->assertStringStartsWith('albums/scans/', $storedPath);
            $this->assertStringEndsWith('.'.$ext, $storedPath);
            $this->assertTrue(UploadSecurity::ownedPath('albums/scans', $storedPath), $storedPath);
        }

        $field = FileUpload::make('cover')->image();
        $validCover = 'tinoleaf/albums/cover/'.str_repeat('aB3', 13).'Z.png';
        $this->assertTrue(UploadSecurity::ownedFieldPath($field, 'albums', $validCover));

        $forty = str_repeat('A', 40);
        $badPaths = [
            'tinoleaf/albums/cover/../../../.env',
            "tinoleaf/albums/cover/{$forty}.png/../../x.png",
            "tinoleaf/albums/cover/{$forty}.php.png",
            "tinoleaf/albums/cover/{$forty}.svg",
            "tinoleaf/albums/cover/{$forty}.php",
            "tinoleaf/albums/cover/{$forty}.PNG",
            "tinoleaf/albums/cover/{$forty}.png\n",
            'tinoleaf/albums/cover/'.str_repeat('A', 39).'.png',
            'tinoleaf/albums/cover/'.str_repeat('A', 41).'.png',
            "tinoleaf/albums/other/{$forty}.png",
        ];
        foreach ($badPaths as $badPath) {
            $this->assertFalse(UploadSecurity::ownedPath('tinoleaf/albums/cover', $badPath), $badPath);
        }
        $this->assertFalse(UploadSecurity::ownedPath('../outside', "../outside/{$forty}.png"));
    }

    public function test_staged_path_and_stored_path_throw_on_invalid_inputs(): void
    {
        $this->expectException(InvalidArgumentException::class);
        UploadSecurity::stagedPath('../bad');
    }

    public function test_generate_stored_filename_rejects_disallowed_mime(): void
    {
        $this->expectException(InvalidArgumentException::class);
        UploadSecurity::generateStoredFilename('image/svg+xml');
    }

    public function test_generate_stored_path_rejects_unsafe_directory(): void
    {
        $this->expectException(InvalidArgumentException::class);
        UploadSecurity::generateStoredPath('../etc', 'image/png');
    }

    public function test_content_disposition_isolation_headers_and_localized_messages(): void
    {
        $inlineHeaders = UploadSecurity::fileResponseHeaders('image/png', 'bìa "mới".png');
        $this->assertSame('image/png', $inlineHeaders['Content-Type']);
        $this->assertSame('nosniff', $inlineHeaders['X-Content-Type-Options']);
        $this->assertSame("sandbox; default-src 'none'", $inlineHeaders['Content-Security-Policy']);
        $this->assertSame('no-store', $inlineHeaders['Cache-Control']);
        $this->assertSame('inline; filename="b_a _m_i_.png"', $inlineHeaders['Content-Disposition']);

        $pdfDisposition = UploadSecurity::contentDisposition('application/pdf', 'hoá đơn.pdf');
        $this->assertSame(
            "attachment; filename=\"ho_ __n.pdf\"; filename*=UTF-8''ho%C3%A1%20%C4%91%C6%A1n.pdf",
            $pdfDisposition,
        );

        // Header injection and path separators are neutralized; non-raster types never render inline.
        $injected = UploadSecurity::contentDisposition('image/svg+xml', "../báo\r\nX-Evil: 1\ncáo.svg");
        $this->assertStringStartsWith('attachment;', $injected);
        $this->assertStringNotContainsString("\r", $injected);
        $this->assertStringNotContainsString("\n", $injected);
        $this->assertStringNotContainsString('/', explode(';', $injected)[1]);

        $this->assertSame('inline; filename="file.jpg"', UploadSecurity::contentDisposition('image/jpeg', "\r\n"));
        $this->assertSame(200, mb_strlen(UploadSecurity::cleanClientFilename(str_repeat('đ', 250)), 'UTF-8'));

        $this->assertSame('Chọn một tệp.', UploadSecurity::chooseFileMessage(Locale::Vi));
        $this->assertSame('Choose a file.', UploadSecurity::chooseFileMessage(Locale::En));
        $this->assertSame('Tệp lớn hơn 64 KB.', UploadSecurity::fileTooLargeMessage(64, Locale::Vi));
        $this->assertSame('The file is larger than 64 KB.', UploadSecurity::fileTooLargeMessage(64, Locale::En));
        $this->assertSame('Loại tệp này không được nhận.', UploadSecurity::fileTypeMessage(Locale::Vi));
        $this->assertSame('Không đọc được ảnh, hoặc ảnh lớn hơn 8192 × 8192 điểm ảnh.', UploadSecurity::imageUnreadableMessage(Locale::Vi));
        $this->assertSame('Tệp không hợp lệ hoặc đã quá hạn; hãy tải lên lại.', UploadSecurity::fileRefusedMessage(Locale::Vi));
        $this->assertSame('Tối đa 2 tệp.', UploadSecurity::tooManyFilesMessage(2, Locale::Vi));
    }

    private function pngHeader(int $width, int $height): string
    {
        return "\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR".pack('NN', $width, $height)."\x08\x06\x00\x00\x00\x00\x00\x00\x00";
    }

    private function localHeader(string $name, string $data, string $extra = '', bool $streamed = false): string
    {
        $flags = $streamed ? 0x08 : 0;
        $size = $streamed ? 0 : strlen($data);
        $crc = $streamed ? 0 : crc32($data);

        return "PK\x03\x04"
            .pack('vvvvvVVVvv', 20, $flags, 0, 0, 0, $crc, $size, $size, strlen($name), strlen($extra))
            .$name
            .$extra
            .$data;
    }

    /** @param  array<int|string, string>  $files */
    private function buildZip(array $files): string
    {
        $local = '';
        $central = '';
        $count = 0;

        foreach ($files as $rawName => $content) {
            $name = (string) $rawName;
            $offset = strlen($local);
            $crc = crc32($content);
            $size = strlen($content);

            $local .= "PK\x03\x04"
                .pack('vvvvvVVVvv', 20, 0, 0, 0, 0, $crc, $size, $size, strlen($name), 0)
                .$name
                .$content;

            $central .= "PK\x01\x02"
                .pack('vvvvvvVVVvvvvvVV', 20, 20, 0, 0, 0, 0, $crc, $size, $size, strlen($name), 0, 0, 0, 0, 0, $offset)
                .$name;

            $count++;
        }

        $eocd = "PK\x05\x06".pack('vvvvVVv', 0, 0, $count, $count, strlen($central), strlen($local), 0);

        return $local.$central.$eocd;
    }
}
