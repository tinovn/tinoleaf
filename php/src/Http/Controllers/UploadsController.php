<?php

declare(strict_types=1);

namespace Tinoleaf\Http\Controllers;

use Illuminate\Cache\RateLimiter;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Contracts\Filesystem\Filesystem;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Throwable;
use Tinoleaf\Database\RecordScope;
use Tinoleaf\Http\Middleware\PanelAccess;
use Tinoleaf\Panel;
use Tinoleaf\Schema\Error as SchemaError;
use Tinoleaf\Schema\FileItem;
use Tinoleaf\Schema\Json;
use Tinoleaf\Support\I18n;
use Tinoleaf\Support\ValidationText;
use Tinoleaf\Uploads\StagedUploads;
use Tinoleaf\Uploads\UploadSecurity;

/**
 * Answers `POST {path}/_uploads/{resource}/{field}`, `GET {path}/_uploads/{id}`, and
 * `GET {path}/_files/{resource}/{key}/{field}` (`schema/v1/http-contract.md` §4, §5, §7).
 */
final class UploadsController
{
    /**
     * `POST {path}/_uploads/{resource}/{field}[?record={key}]`
     */
    public function store(Request $request, string $resource, string $field): Response
    {
        [$panel, $user] = self::resolvePanelUser($request);
        if ($panel instanceof Response) {
            return $panel;
        }

        $resourceClass = $panel->findResource($resource);
        if ($resourceClass === null) {
            return self::errorResponse(404, 'Not Found');
        }

        $uploadField = StagedUploads::findUploadField($resourceClass, $field);
        if ($uploadField === null) {
            return self::errorResponse(404, 'Not Found');
        }

        // Permissions BEFORE rate limiter and BEFORE reading any file bytes (`403` beats `413`/`415`/`422`).
        if ($request->query->has('record')) {
            $rawRecord = $request->query('record');
            $recordKey = is_string($rawRecord) ? $rawRecord : '';
            $record = RecordScope::find($resourceClass, $user, $recordKey, RecordScope::SCOPE_ANY);
            if ($record === null) {
                return self::errorResponse(404, 'Not Found');
            }
            if (! $resourceClass::canUpdate($user, $record)) {
                return self::errorResponse(403, 'This action is unauthorized.');
            }
        } elseif (! $resourceClass::canCreate($user)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        $userId = StagedUploads::userId($user);
        $rateKey = sprintf('tinoleaf:%s:upload:%s', $panel->getId(), $userId);
        /** @var RateLimiter $limiter */
        $limiter = app(RateLimiter::class);
        $hits = $limiter->increment($rateKey, StagedUploads::RATE_LIMIT_DECAY_SECONDS);
        if ($hits > StagedUploads::RATE_LIMIT_MAX_ATTEMPTS) {
            return self::tooManyRequestsResponse(max(1, $limiter->availableIn($rateKey)));
        }

        $locale = $panel->getLocale();
        $maxKb = $uploadField->getMaxKb();
        $maxBytes = $maxKb * 1024;

        $uploaded = $request->files->get('file');
        if (! $uploaded instanceof UploadedFile) {
            return ValidationText::response($locale, [
                'file' => [UploadSecurity::chooseFileMessage($locale)],
            ]);
        }

        $uploadErr = $uploaded->getError();
        if ($uploadErr === UPLOAD_ERR_INI_SIZE || $uploadErr === UPLOAD_ERR_FORM_SIZE) {
            return self::errorResponse(413, UploadSecurity::fileTooLargeMessage($maxKb, $locale));
        }
        if ($uploadErr !== UPLOAD_ERR_OK) {
            return ValidationText::response($locale, [
                'file' => [UploadSecurity::chooseFileMessage($locale)],
            ]);
        }

        $reportedSize = $uploaded->getSize();
        if (is_int($reportedSize) && $reportedSize > $maxBytes) {
            return self::errorResponse(413, UploadSecurity::fileTooLargeMessage($maxKb, $locale));
        }

        $filePath = $uploaded->getRealPath();
        $pathToRead = is_string($filePath) && $filePath !== '' ? $filePath : $uploaded->getPathname();
        if ($pathToRead === '' || ! is_file($pathToRead) || ! is_readable($pathToRead)) {
            return ValidationText::response($locale, [
                'file' => [UploadSecurity::chooseFileMessage($locale)],
            ]);
        }

        $actualSize = @filesize($pathToRead);
        if (is_int($actualSize) && $actualSize > $maxBytes) {
            return self::errorResponse(413, UploadSecurity::fileTooLargeMessage($maxKb, $locale));
        }

        $bytes = @file_get_contents($pathToRead, false, null, 0, $maxBytes + 1);
        if (! is_string($bytes)) {
            return ValidationText::response($locale, [
                'file' => [UploadSecurity::chooseFileMessage($locale)],
            ]);
        }
        if (strlen($bytes) > $maxBytes) {
            return self::errorResponse(413, UploadSecurity::fileTooLargeMessage($maxKb, $locale));
        }

        // Strict magic-byte MIME detection at offset 0.
        $mime = UploadSecurity::detectMime($bytes);
        if ($mime === null || ! UploadSecurity::isAcceptedMime($mime, $uploadField->getAcceptedTypes(), $uploadField->isImage())) {
            return self::errorResponse(415, UploadSecurity::fileTypeMessage($locale));
        }

        // Raster image header dimensions must be readable and within 1..=8192 px on both axes.
        if (UploadSecurity::isRasterImage($mime) && ! UploadSecurity::isValidImageSize($mime, $bytes)) {
            return ValidationText::response($locale, [
                'file' => [UploadSecurity::imageUnreadableMessage($locale)],
            ]);
        }

        $slug = $resourceClass::slug();
        $disk = Storage::disk($uploadField->getDisk());
        $staged = StagedUploads::stageBytes(
            disk: $disk,
            panelId: $panel->getId(),
            userId: $userId,
            resourceSlug: $slug,
            fieldName: $uploadField->getName(),
            mime: $mime,
            clientFilename: (string) $uploaded->getClientOriginalName(),
            bytes: $bytes,
        );

        $item = new FileItem(
            value: StagedUploads::TOKEN_PREFIX.$staged['id'],
            url: rtrim($panel->getPath(), '/').'/_uploads/'.$staged['id'],
            name: $staged['name'] !== '' ? $staged['name'] : null,
            mime: $mime,
            size: $staged['size'],
        );

        return new Response(
            Json::encode($item),
            200,
            ['Content-Type' => 'application/json'],
        );
    }

    /**
     * `GET {path}/_uploads/{id}`
     */
    public function showStaged(Request $request, string $id): Response
    {
        [$panel, $user] = self::resolvePanelUser($request);
        if ($panel instanceof Response) {
            return $panel;
        }

        if (! UploadSecurity::isValidStagedId($id)) {
            return self::errorResponse(404, 'Not Found');
        }

        $userId = StagedUploads::userId($user);
        foreach (StagedUploads::panelDisks($panel) as $diskName) {
            $disk = Storage::disk($diskName);
            $note = StagedUploads::readFreshNote($disk, $id, $panel->getId(), $userId);
            if ($note !== null) {
                return self::serveFile($disk, UploadSecurity::stagedPath($id), $note['mime'], $note['name']);
            }
        }

        return self::errorResponse(404, 'Not Found');
    }

    /**
     * `GET {path}/_files/{resource}/{key}/{field}[?index=]`
     */
    public function showFile(Request $request, string $resource, string $key, string $field): Response
    {
        [$panel, $user] = self::resolvePanelUser($request);
        if ($panel instanceof Response) {
            return $panel;
        }

        $resourceClass = $panel->findResource($resource);
        if ($resourceClass === null) {
            return self::errorResponse(404, 'Not Found');
        }

        $uploadField = StagedUploads::findUploadField($resourceClass, $field);
        if ($uploadField === null) {
            return self::errorResponse(404, 'Not Found');
        }

        // Record permissions BEFORE query parameter parsing (`403` beats `422`).
        if (! $resourceClass::canViewAny($user)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        $record = RecordScope::find($resourceClass, $user, $key, RecordScope::SCOPE_ANY);
        if ($record === null) {
            return self::errorResponse(404, 'Not Found');
        }

        if (! $resourceClass::canView($user, $record)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        $locale = $panel->getLocale();
        $index = 0;
        if ($request->query->has('index')) {
            $rawIndex = $request->query('index');
            if ($rawIndex !== null && $rawIndex !== '') {
                $parsedIndex = self::parseNonNegativeInt($rawIndex);
                if ($parsedIndex === null) {
                    return ValidationText::response($locale, [
                        'index' => [I18n::get('options_key_invalid', $locale)],
                    ]);
                }
                $index = $parsedIndex;
            }
        }

        $slug = $resourceClass::slug();
        $paths = StagedUploads::storedPaths($record->getAttribute($uploadField->getName()));
        if ($index >= count($paths)) {
            return self::errorResponse(404, 'Not Found');
        }

        $path = $paths[$index];
        if (! UploadSecurity::ownedFieldPath($uploadField, $slug, $path)) {
            return self::errorResponse(404, 'Not Found');
        }

        $mime = UploadSecurity::mimeFromPath($path);
        if ($mime === null) {
            return self::errorResponse(404, 'Not Found');
        }

        $slash = strrpos($path, '/');
        $filename = $slash !== false ? substr($path, $slash + 1) : $path;

        return self::serveFile(Storage::disk($uploadField->getDisk()), $path, $mime, $filename);
    }

    private static function serveFile(Filesystem $disk, string $path, string $mime, string $filename): Response
    {
        try {
            if (! $disk->exists($path)) {
                return self::errorResponse(404, 'Not Found');
            }
            $stream = $disk->readStream($path);
        } catch (Throwable) {
            return self::errorResponse(404, 'Not Found');
        }

        if (! is_resource($stream)) {
            return self::errorResponse(404, 'Not Found');
        }

        $headers = UploadSecurity::fileResponseHeaders($mime, $filename);
        try {
            $size = $disk->size($path);
            if ($size >= 0) {
                $headers['Content-Length'] = (string) $size;
            }
        } catch (Throwable) {
            // Stream length is optional when the underlying adapter does not report stat size.
        }

        return new StreamedResponse(
            static function () use ($stream): void {
                try {
                    fpassthru($stream);
                } finally {
                    self::closeStream($stream);
                }
            },
            200,
            $headers,
        );
    }

    private static function closeStream(mixed $stream): void
    {
        if (is_resource($stream)) {
            fclose($stream);
        }
    }

    private static function parseNonNegativeInt(mixed $raw): ?int
    {
        if (is_int($raw)) {
            return $raw >= 0 ? $raw : null;
        }
        if (! is_string($raw) || preg_match('/\A(?:0|[1-9][0-9]*)\z/', $raw) !== 1) {
            return null;
        }

        $parsed = filter_var($raw, FILTER_VALIDATE_INT);

        return is_int($parsed) && $parsed >= 0 ? $parsed : null;
    }

    /**
     * @return array{0: Panel, 1: Authenticatable}|array{0: Response, 1: null}
     */
    private static function resolvePanelUser(Request $request): array
    {
        $panel = $request->attributes->get(PanelAccess::ATTR_PANEL);
        $user = $request->attributes->get(PanelAccess::ATTR_USER);

        if (! $panel instanceof Panel || ! $user instanceof Authenticatable) {
            return [self::errorResponse(401, 'Unauthenticated.'), null];
        }

        return [$panel, $user];
    }

    private static function tooManyRequestsResponse(int $retryAfter): Response
    {
        return new Response(
            Json::encode(new SchemaError(message: 'Too Many Attempts.')),
            429,
            [
                'Content-Type' => 'application/json',
                'Retry-After' => (string) $retryAfter,
            ],
        );
    }

    private static function errorResponse(int $status, string $message): Response
    {
        return new Response(
            Json::encode(new SchemaError(message: $message)),
            $status,
            ['Content-Type' => 'application/json'],
        );
    }
}
