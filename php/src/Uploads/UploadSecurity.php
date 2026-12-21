<?php

declare(strict_types=1);

namespace Tinoleaf\Uploads;

use InvalidArgumentException;
use Tinoleaf\Forms\Components\FileUpload;
use Tinoleaf\Schema\Locale;

/**
 * File upload security primitives: magic-byte MIME detection for the 9 allowed binary formats,
 * hard refusal of scriptable/executable payloads, raster image header dimension bounds (1..=8192),
 * random 32-char staging IDs and 40-char stored filenames, owned-path verification, and safe
 * Content-Disposition / isolation response headers (schema/v1/http-contract.md §4, §7).
 */
final class UploadSecurity
{
    public const string STAGING_DIRECTORY = 'tinoleaf-staging';

    public const int STAGED_TTL_SECONDS = 7_200;

    public const int STAGED_ID_LENGTH = 32;

    public const int STORED_NAME_LENGTH = 40;

    public const int MAX_CLIENT_NAME_LENGTH = 200;

    public const int DEFAULT_MAX_KB = 5_120;

    public const int MAX_KB = 20_480;

    public const int MAX_IMAGE_SIDE = 8_192;

    public const string FILE_CONTENT_SECURITY_POLICY = "sandbox; default-src 'none'";

    private const string ALPHANUMERIC = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

    /** @var list<string> */
    public const array RASTER_IMAGE_TYPES = [
        'image/jpeg',
        'image/png',
        'image/webp',
        'image/gif',
    ];

    /** @var array<string, string> */
    public const array KNOWN_TYPES = [
        'image/jpeg' => 'jpg',
        'image/png' => 'png',
        'image/webp' => 'webp',
        'image/gif' => 'gif',
        'application/pdf' => 'pdf',
        'application/zip' => 'zip',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document' => 'docx',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' => 'xlsx',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation' => 'pptx',
    ];

    /** @var list<string> */
    public const array REFUSED_TYPES = [
        'image/svg+xml',
        'text/html',
        'application/xhtml+xml',
        'text/javascript',
        'application/javascript',
        'text/xml',
        'application/xml',
        'application/x-httpd-php',
        'application/x-sh',
        'application/x-msdownload',
    ];

    private function __construct() {}

    /**
     * Detects one of the 9 allowed MIME types strictly from the file's magic bytes (offset 0),
     * returning null for SVG/HTML/XML/script/PHP/executables, disguised containers, or unknown formats.
     */
    public static function detectMime(string $bytes): ?string
    {
        $len = strlen($bytes);
        if ($len < 3) {
            return null;
        }

        if (str_starts_with($bytes, "\x89PNG\r\n\x1a\n")) {
            return 'image/png';
        }

        if (str_starts_with($bytes, "\xFF\xD8\xFF")) {
            return 'image/jpeg';
        }

        if (str_starts_with($bytes, 'GIF87a') || str_starts_with($bytes, 'GIF89a')) {
            return 'image/gif';
        }

        if ($len >= 12 && str_starts_with($bytes, 'RIFF') && substr($bytes, 8, 4) === 'WEBP') {
            return 'image/webp';
        }

        if (str_starts_with($bytes, '%PDF-')) {
            return 'application/pdf';
        }

        if (str_starts_with($bytes, "PK\x05\x06")) {
            return $len >= 22 ? 'application/zip' : null;
        }

        if (str_starts_with($bytes, "PK\x07\x08")) {
            return $len >= 16 ? 'application/zip' : null;
        }

        if (str_starts_with($bytes, "PK\x03\x04")) {
            return self::detectZipBasedMime($bytes);
        }

        return null;
    }

    /** Detects one of the 9 allowed MIME types by reading the bytes of an on-disk file. */
    public static function detectMimeFromFile(string $filePath): ?string
    {
        if (! is_file($filePath) || ! is_readable($filePath)) {
            return null;
        }

        $bytes = @file_get_contents($filePath);
        if (! is_string($bytes)) {
            return null;
        }

        return self::detectMime($bytes);
    }

    /** Returns the fixed extension Tinoleaf uses for a known MIME type, or null if unsupported. */
    public static function extensionForMime(string $mime): ?string
    {
        return self::KNOWN_TYPES[$mime] ?? null;
    }

    /** Resolves the MIME type of a stored path from its extension, or null if not one of the 9 kept types. */
    public static function mimeFromPath(string $path): ?string
    {
        $dot = strrpos($path, '.');
        if ($dot === false) {
            return null;
        }

        $ext = substr($path, $dot + 1);
        foreach (self::KNOWN_TYPES as $mime => $knownExt) {
            if ($knownExt === $ext) {
                return $mime;
            }
        }

        return null;
    }

    /** Returns why a MIME type cannot be accepted by a FileUpload field, or null when allowed. */
    public static function refusedReason(string $mime): ?string
    {
        if (in_array($mime, self::REFUSED_TYPES, true)) {
            return "`{$mime}` can run script in the browser and is never accepted";
        }

        if (! isset(self::KNOWN_TYPES[$mime])) {
            return "`{$mime}` cannot be recognised from a file's first bytes; use one of ".implode(', ', array_keys(self::KNOWN_TYPES));
        }

        return null;
    }

    /**
     * Reports whether a detected MIME type is allowed by a field's accepted list and image mode.
     *
     * @param  list<string>  $accept
     */
    public static function isAcceptedMime(string $mime, array $accept, bool $image = false): bool
    {
        return in_array($mime, $accept, true)
            && self::refusedReason($mime) === null
            && (! $image || self::isRasterImage($mime));
    }

    /** Reports whether $mime is one of the four raster image types (jpeg, png, webp, gif). */
    public static function isRasterImage(string $mime): bool
    {
        return in_array($mime, self::RASTER_IMAGE_TYPES, true);
    }

    /** Reports whether a file of $mime may be displayed inline rather than downloaded as an attachment. */
    public static function isShownInline(string $mime): bool
    {
        return self::isRasterImage($mime);
    }

    /** Reports whether a storage directory stays inside its disk (segments of [a-z0-9_-] joined by single /). */
    public static function isValidDirectory(string $directory): bool
    {
        return $directory !== '' && preg_match('/\A[a-z0-9_-]+(?:\/[a-z0-9_-]+)*\z/', $directory) === 1;
    }

    /**
     * Reads [width, height] in pixels from a PNG, GIF, WebP, or JPEG header, or null if unreadable/corrupt.
     *
     * @return array{0: int, 1: int}|null
     */
    public static function imageSize(string $mime, string $bytes): ?array
    {
        $len = strlen($bytes);

        $size = match ($mime) {
            'image/png' => ($len >= 24 && str_starts_with($bytes, "\x89PNG\r\n\x1a\n") && substr($bytes, 12, 4) === 'IHDR')
                ? [self::u32be($bytes, 16), self::u32be($bytes, 20)]
                : null,
            'image/gif' => ($len >= 10 && (str_starts_with($bytes, 'GIF87a') || str_starts_with($bytes, 'GIF89a')))
                ? [self::u16le($bytes, 6), self::u16le($bytes, 8)]
                : null,
            'image/webp' => self::webpSize($bytes),
            'image/jpeg' => self::jpegSize($bytes),
            default => null,
        };

        if ($size === null || $size[0] <= 0 || $size[1] <= 0) {
            return null;
        }

        return $size;
    }

    /** Reports whether $bytes has readable raster dimensions within 1..=$maxSide on both axes. */
    public static function isValidImageSize(string $mime, string $bytes, int $maxSide = self::MAX_IMAGE_SIDE): bool
    {
        if ($maxSide < 1 || ! self::isRasterImage($mime)) {
            return false;
        }

        $size = self::imageSize($mime, $bytes);
        if ($size === null) {
            return false;
        }

        return $size[0] >= 1 && $size[0] <= $maxSide && $size[1] >= 1 && $size[1] <= $maxSide;
    }

    /** Generates a cryptographically random 32-character ASCII alphanumeric staging identifier. */
    public static function generateStagedId(): string
    {
        return self::randomAlphanumeric(self::STAGED_ID_LENGTH);
    }

    /** Validates that a staging identifier is strictly 32 ASCII alphanumeric characters. */
    public static function isValidStagedId(string $id): bool
    {
        return strlen($id) === self::STAGED_ID_LENGTH
            && preg_match('/\A[A-Za-z0-9]{32}\z/', $id) === 1;
    }

    /** Storage path of a staged binary file on its disk. */
    public static function stagedPath(string $id): string
    {
        if (! self::isValidStagedId($id)) {
            throw new InvalidArgumentException('Invalid staged upload identifier.');
        }

        return self::STAGING_DIRECTORY.'/'.$id;
    }

    /** Storage path of the JSON metadata sidecar next to a staged file. */
    public static function stagedNotePath(string $id): string
    {
        if (! self::isValidStagedId($id)) {
            throw new InvalidArgumentException('Invalid staged upload identifier.');
        }

        return self::STAGING_DIRECTORY.'/'.$id.'.json';
    }

    /** Generates a cryptographically random 40-character ASCII alphanumeric stored filename stem. */
    public static function generateStoredStem(): string
    {
        return self::randomAlphanumeric(self::STORED_NAME_LENGTH);
    }

    /** Validates that a stored filename stem is strictly 40 ASCII alphanumeric characters. */
    public static function isValidStoredStem(string $stem): bool
    {
        return strlen($stem) === self::STORED_NAME_LENGTH
            && preg_match('/\A[A-Za-z0-9]{40}\z/', $stem) === 1;
    }

    /** Generates `{40-char-alnum}.{ext}` for one of the 9 allowed MIME types. */
    public static function generateStoredFilename(string $mime): string
    {
        $ext = self::extensionForMime($mime);
        if ($ext === null) {
            throw new InvalidArgumentException("Unsupported upload MIME type `{$mime}`.");
        }

        return self::generateStoredStem().'.'.$ext;
    }

    /** Generates `{directory}/{40-char-alnum}.{ext}` after verifying the directory and MIME type. */
    public static function generateStoredPath(string $directory, string $mime): string
    {
        if (! self::isValidDirectory($directory)) {
            throw new InvalidArgumentException("Invalid upload directory `{$directory}`.");
        }

        return $directory.'/'.self::generateStoredFilename($mime);
    }

    /**
     * Reports whether $path is a Tinoleaf-owned stored file inside $directory:
     * strictly `^{directory}/[A-Za-z0-9]{40}\.(jpg|png|webp|gif|pdf|zip|docx|xlsx|pptx)$`.
     */
    public static function ownedPath(string $directory, string $path): bool
    {
        if (! self::isValidDirectory($directory)) {
            return false;
        }

        $prefix = $directory.'/';
        if (! str_starts_with($path, $prefix)) {
            return false;
        }

        $filename = substr($path, strlen($prefix));

        return preg_match('/\A[A-Za-z0-9]{40}\.(?:jpg|png|webp|gif|pdf|zip|docx|xlsx|pptx)\z/', $filename) === 1;
    }

    /** Reports whether $path is owned by the given FileUpload field on $resourceSlug. */
    public static function ownedFieldPath(FileUpload $field, string $resourceSlug, string $path): bool
    {
        return self::ownedPath($field->resolveDirectory($resourceSlug), $path);
    }

    /** Strips control characters from a client-supplied filename and truncates to 200 UTF-8 characters. */
    public static function cleanClientFilename(string $name): string
    {
        $scrubbed = mb_scrub($name, 'UTF-8');
        $withoutControl = preg_replace('/\p{Cc}+/u', '', $scrubbed) ?? '';

        return mb_substr($withoutControl, 0, self::MAX_CLIENT_NAME_LENGTH, 'UTF-8');
    }

    /** Converts a filename to a safe quoted-string ASCII fallback (replacing quotes, slashes, backslashes, non-ASCII with `_`). */
    public static function asciiSafeFilename(string $filename): string
    {
        $clean = self::cleanClientFilename($filename);
        if ($clean === '') {
            return 'file';
        }

        $chars = mb_str_split($clean, 1, 'UTF-8');
        $out = '';
        foreach ($chars as $ch) {
            if (strlen($ch) === 1) {
                $ord = ord($ch[0]);
                if ($ord >= 0x20 && $ord < 0x7F && $ch !== '"' && $ch !== '\\' && $ch !== '/') {
                    $out .= $ch;

                    continue;
                }
            }
            $out .= '_';
        }

        return $out;
    }

    /**
     * Builds the Content-Disposition header value per http-contract.md §7:
     * - `inline; filename="<ascii-safe>"` only for the 4 raster image types;
     * - `attachment; filename="<ascii-safe>"; filename*=UTF-8''<rfc5987>` for every other type.
     */
    public static function contentDisposition(string $mime, string $filename): string
    {
        $clean = self::cleanClientFilename($filename);
        if ($clean === '') {
            $ext = self::extensionForMime($mime);
            $clean = $ext !== null ? 'file.'.$ext : 'file';
        } else {
            $clean = str_replace(['/', '\\'], '_', $clean);
        }

        $ascii = self::asciiSafeFilename($clean);
        if (self::isShownInline($mime)) {
            return sprintf('inline; filename="%s"', $ascii);
        }

        return sprintf("attachment; filename=\"%s\"; filename*=UTF-8''%s", $ascii, rawurlencode($clean));
    }

    /**
     * Isolation headers attached to every `_uploads/{id}` and `_files/...` stream response (§7).
     *
     * @return array<string, string>
     */
    public static function fileResponseHeaders(string $mime, string $filename): array
    {
        return [
            'Content-Type' => $mime,
            'X-Content-Type-Options' => 'nosniff',
            'Content-Security-Policy' => self::FILE_CONTENT_SECURITY_POLICY,
            'Cache-Control' => 'no-store',
            'Content-Disposition' => self::contentDisposition($mime, $filename),
        ];
    }

    public static function chooseFileMessage(Locale $locale = Locale::Vi): string
    {
        return $locale === Locale::En ? 'Choose a file.' : 'Chọn một tệp.';
    }

    public static function fileTooLargeMessage(int $maxKb, Locale $locale = Locale::Vi): string
    {
        return $locale === Locale::En
            ? sprintf('The file is larger than %d KB.', $maxKb)
            : sprintf('Tệp lớn hơn %d KB.', $maxKb);
    }

    public static function fileTypeMessage(Locale $locale = Locale::Vi): string
    {
        return $locale === Locale::En
            ? 'This type of file is not accepted.'
            : 'Loại tệp này không được nhận.';
    }

    public static function imageUnreadableMessage(Locale $locale = Locale::Vi): string
    {
        return $locale === Locale::En
            ? 'The image cannot be read, or it is larger than 8192 × 8192 pixels.'
            : 'Không đọc được ảnh, hoặc ảnh lớn hơn 8192 × 8192 điểm ảnh.';
    }

    public static function fileRefusedMessage(Locale $locale = Locale::Vi): string
    {
        return $locale === Locale::En
            ? 'The file is not valid or has expired; upload it again.'
            : 'Tệp không hợp lệ hoặc đã quá hạn; hãy tải lên lại.';
    }

    public static function tooManyFilesMessage(int $maxFiles, Locale $locale = Locale::Vi): string
    {
        return $locale === Locale::En
            ? sprintf('At most %d files.', $maxFiles)
            : sprintf('Tối đa %d tệp.', $maxFiles);
    }

    /** Distinguishes docx, xlsx, pptx, and plain zip while rejecting JAR, APK, EPUB, ODF, Visio, KMZ, and macro-enabled OOXML. */
    private static function detectZipBasedMime(string $bytes): ?string
    {
        $len = strlen($bytes);
        if ($len < 30) {
            return null;
        }

        // OpenDocument and EPUB containers store uncompressed `mimetype<mime>` starting at offset 30.
        if (self::matchesAt($bytes, 'mimetypeapplication/epub+zip', 30)
            || self::matchesAt($bytes, 'mimetypeapplication/vnd.oasis.opendocument.', 30)
            || self::matchesAt($bytes, 'mimetypeapplication/vnd.sun.xml.', 30)) {
            return null;
        }

        // Executable JAR archives carry 0xCAFE as the first extra-field header ID of entry 0.
        $firstNameLen = self::u16le($bytes, 26);
        $firstExtraLen = self::u16le($bytes, 28);
        if ($len < 30 + $firstNameLen) {
            return null;
        }
        if ($firstExtraLen >= 4 && $len >= 30 + $firstNameLen + 2 && self::u16le($bytes, 30 + $firstNameLen) === 0xCAFE) {
            return null;
        }

        $entries = self::extractZipEntryNames($bytes);
        if ($entries === []) {
            return null;
        }

        // Regular JAR archives start with META-INF/ or META-INF/MANIFEST.MF.
        if ($entries[0] === 'META-INF/' || $entries[0] === 'META-INF/MANIFEST.MF') {
            return null;
        }

        $scanLimit = min(count($entries), 100);
        for ($i = 0; $i < $scanLimit; $i++) {
            $entry = $entries[$i];
            if ($entry === 'AndroidManifest.xml'
                || $entry === 'classes.dex'
                || $entry === 'resources.arsc'
                || $entry === 'META-INF/com/android/build/gradle/app-metadata.properties'
                || $entry === 'res/drawable'
                || str_starts_with($entry, 'res/drawable/')
                || $entry === 'doc.kml') {
                return null;
            }
        }

        // Reject macro-enabled Office packages (.docm, .xlsm, .pptm) disguised as .docx/.xlsx/.pptx.
        foreach ($entries as $entry) {
            $lower = strtolower($entry);
            if ($lower === 'vbaproject.bin' || str_ends_with($lower, '/vbaproject.bin')) {
                return null;
            }
        }

        if (self::isMsoXml($entries, 'visio/')) {
            return null;
        }
        if (self::isMsoXml($entries, 'word/')) {
            return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
        }
        if (self::isMsoXml($entries, 'ppt/')) {
            return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
        }
        if (self::isMsoXml($entries, 'xl/')) {
            return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
        }

        return 'application/zip';
    }

    /**
     * Checks OOXML archive entries using Go mimetype's `msoxml` rule:
     * entry 0 must either match $dirPrefix directly or be a standard OOXML package root entry.
     *
     * @param  list<string>  $entries
     */
    private static function isMsoXml(array $entries, string $dirPrefix): bool
    {
        $limit = min(count($entries), 100);
        for ($i = 0; $i < $limit; $i++) {
            $entry = $entries[$i];
            if (str_starts_with($entry, $dirPrefix)) {
                return true;
            }
            if ($i === 0
                && $entry !== '[Content_Types].xml'
                && ! str_starts_with($entry, '_rels/')
                && ! str_starts_with($entry, 'docProps/')
                && ! str_starts_with($entry, 'customXml/')
                && ! str_starts_with($entry, '[trash]/')) {
                return false;
            }
        }

        return false;
    }

    /**
     * Extracts top-level ZIP entry names from the Central Directory when present,
     * falling back to Local File Headers for truncated magic-byte slices.
     *
     * @return list<string>
     */
    private static function extractZipEntryNames(string $bytes): array
    {
        $fromCentral = self::extractCentralDirectoryEntries($bytes);
        if ($fromCentral !== null) {
            return $fromCentral;
        }

        $len = strlen($bytes);
        $entries = [];
        $at = 0;
        while (count($entries) < 100 && $at + 30 <= $len && substr($bytes, $at, 4) === "PK\x03\x04") {
            $flags = self::u16le($bytes, $at + 6);
            $compressedSize = self::u32le($bytes, $at + 18);
            $nameLen = self::u16le($bytes, $at + 26);
            $extraLen = self::u16le($bytes, $at + 28);
            if ($at + 30 + $nameLen > $len) {
                break;
            }

            $entries[] = substr($bytes, $at + 30, $nameLen);
            $dataStart = $at + 30 + $nameLen + $extraLen;
            if (($flags & 0x08) !== 0 && $compressedSize === 0) {
                if ($dataStart > $len) {
                    break;
                }
                $next = strpos($bytes, "PK\x03\x04", $dataStart);
                if ($next === false) {
                    break;
                }
                $at = $next;
            } else {
                $at = $dataStart + $compressedSize;
            }
        }

        return $entries;
    }

    /** @return list<string>|null */
    private static function extractCentralDirectoryEntries(string $bytes): ?array
    {
        $len = strlen($bytes);
        if ($len < 22) {
            return null;
        }

        $minEocd = max(0, $len - 65_557);
        $eocd = null;
        for ($pos = $len - 22; $pos >= $minEocd; $pos--) {
            if ($bytes[$pos] === 'P'
                && $bytes[$pos + 1] === 'K'
                && $bytes[$pos + 2] === "\x05"
                && $bytes[$pos + 3] === "\x06") {
                $commentLen = self::u16le($bytes, $pos + 20);
                if ($pos + 22 + $commentLen === $len) {
                    $eocd = $pos;
                    break;
                }
            }
        }

        if ($eocd === null) {
            return null;
        }

        $totalEntries = self::u16le($bytes, $eocd + 10);
        $cdSize = self::u32le($bytes, $eocd + 12);
        $cdOffset = self::u32le($bytes, $eocd + 16);
        if ($cdOffset + $cdSize > $eocd) {
            return null;
        }
        if ($totalEntries === 0) {
            return [];
        }
        if ($cdOffset + 46 > $eocd || substr($bytes, $cdOffset, 4) !== "PK\x01\x02") {
            return null;
        }

        $entries = [];
        $at = $cdOffset;
        $cdEnd = $cdOffset + $cdSize;
        $maxEntries = min($totalEntries, 4_096);
        while (count($entries) < $maxEntries && $at + 46 <= $cdEnd) {
            if (substr($bytes, $at, 4) !== "PK\x01\x02") {
                return null;
            }
            $nameLen = self::u16le($bytes, $at + 28);
            $extraLen = self::u16le($bytes, $at + 30);
            $commentLen = self::u16le($bytes, $at + 32);
            if ($at + 46 + $nameLen > $cdEnd) {
                return null;
            }
            $entries[] = substr($bytes, $at + 46, $nameLen);
            $at += 46 + $nameLen + $extraLen + $commentLen;
        }

        return $entries;
    }

    /** @return array{0: int, 1: int}|null */
    private static function webpSize(string $bytes): ?array
    {
        $len = strlen($bytes);
        if ($len < 16 || ! str_starts_with($bytes, 'RIFF') || substr($bytes, 8, 4) !== 'WEBP') {
            return null;
        }

        $chunk = substr($bytes, 12, 4);
        if ($chunk === 'VP8 ') {
            if ($len < 30 || ord($bytes[23]) !== 0x9D || ord($bytes[24]) !== 0x01 || ord($bytes[25]) !== 0x2A) {
                return null;
            }

            return [self::u16le($bytes, 26) & 0x3FFF, self::u16le($bytes, 28) & 0x3FFF];
        }

        if ($chunk === 'VP8L') {
            if ($len < 25 || ord($bytes[20]) !== 0x2F) {
                return null;
            }
            $bits = self::u32le($bytes, 21);

            return [($bits & 0x3FFF) + 1, (($bits >> 14) & 0x3FFF) + 1];
        }

        if ($chunk === 'VP8X') {
            if ($len < 30) {
                return null;
            }

            return [self::u24le($bytes, 24) + 1, self::u24le($bytes, 27) + 1];
        }

        return null;
    }

    /** @return array{0: int, 1: int}|null */
    private static function jpegSize(string $bytes): ?array
    {
        $len = strlen($bytes);
        if ($len < 2 || ord($bytes[0]) !== 0xFF || ord($bytes[1]) !== 0xD8) {
            return null;
        }

        $at = 2;
        while (true) {
            while ($at + 2 <= $len && ord($bytes[$at]) === 0xFF && ord($bytes[$at + 1]) === 0xFF) {
                $at++;
            }
            if ($at + 2 > $len || ord($bytes[$at]) !== 0xFF) {
                return null;
            }

            $marker = ord($bytes[$at + 1]);
            if ($marker === 0x00 || $marker === 0xD8 || $marker === 0xD9 || $marker === 0xDA) {
                return null;
            }
            if ($marker === 0x01 || ($marker >= 0xD0 && $marker <= 0xD7)) {
                $at += 2;

                continue;
            }
            if ($at + 4 > $len) {
                return null;
            }

            $length = self::u16be($bytes, $at + 2);
            if ($marker >= 0xC0 && $marker <= 0xCF && $marker !== 0xC4 && $marker !== 0xC8 && $marker !== 0xCC) {
                if ($at + 9 > $len) {
                    return null;
                }

                return [self::u16be($bytes, $at + 7), self::u16be($bytes, $at + 5)];
            }
            if ($length < 2) {
                return null;
            }

            $at += 2 + $length;
        }
    }

    private static function randomAlphanumeric(int $length): string
    {
        $alphabet = self::ALPHANUMERIC;
        $max = strlen($alphabet) - 1;
        $out = '';
        for ($i = 0; $i < $length; $i++) {
            $out .= $alphabet[random_int(0, $max)];
        }

        return $out;
    }

    private static function matchesAt(string $bytes, string $needle, int $offset): bool
    {
        return strlen($bytes) >= $offset + strlen($needle)
            && substr_compare($bytes, $needle, $offset, strlen($needle)) === 0;
    }

    private static function u16be(string $b, int $at): int
    {
        return (ord($b[$at]) << 8) | ord($b[$at + 1]);
    }

    private static function u16le(string $b, int $at): int
    {
        return ord($b[$at]) | (ord($b[$at + 1]) << 8);
    }

    private static function u24le(string $b, int $at): int
    {
        return ord($b[$at]) | (ord($b[$at + 1]) << 8) | (ord($b[$at + 2]) << 16);
    }

    private static function u32be(string $b, int $at): int
    {
        return (ord($b[$at]) << 24)
            | (ord($b[$at + 1]) << 16)
            | (ord($b[$at + 2]) << 8)
            | ord($b[$at + 3]);
    }

    private static function u32le(string $b, int $at): int
    {
        return ord($b[$at])
            | (ord($b[$at + 1]) << 8)
            | (ord($b[$at + 2]) << 16)
            | (ord($b[$at + 3]) << 24);
    }
}
