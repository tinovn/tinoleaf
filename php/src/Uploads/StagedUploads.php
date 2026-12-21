<?php

declare(strict_types=1);

namespace Tinoleaf\Uploads;

use Carbon\CarbonImmutable;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Contracts\Filesystem\Filesystem;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use InvalidArgumentException;
use JsonException;
use RuntimeException;
use Throwable;
use Tinoleaf\Check\ResourceInspector;
use Tinoleaf\Contracts\UploadStorageContract;
use Tinoleaf\Forms\Components\FileUpload;
use Tinoleaf\Forms\Form;
use Tinoleaf\Panel;
use Tinoleaf\Schema\FileItem;
use Traversable;

/**
 * Private two-step upload storage implementing `UploadStorageContract` (`schema/v1/http-contract.md` §4, §7):
 * stages verified uploads under `tinoleaf-staging/<32-char-id>` with JSON metadata sidecars, copies valid
 * `"upload:<id>"` tokens into `{directory}/<40-char>.{ext}` on record save, and cleans up staging/orphaned files.
 */
final class StagedUploads implements UploadStorageContract
{
    public const string TOKEN_PREFIX = 'upload:';

    public const int RATE_LIMIT_MAX_ATTEMPTS = 30;

    public const int RATE_LIMIT_DECAY_SECONDS = 600;

    public function rowMediaUrl(
        Panel $panel,
        string $resourceSlug,
        string $recordKey,
        string $field,
        mixed $stored,
        ?string $directory = null,
    ): ?string {
        if (self::storedPaths($stored) === []) {
            return null;
        }

        return self::fileUrl($panel->getPath(), $resourceSlug, $recordKey, $field, 0);
    }

    public function recordFiles(
        Panel $panel,
        string $resourceSlug,
        string $recordKey,
        string $field,
        mixed $stored,
        ?string $directory = null,
    ): array {
        $items = [];
        foreach (self::storedPaths($stored) as $index => $path) {
            $slash = strrpos($path, '/');
            $name = $slash !== false ? substr($path, $slash + 1) : $path;

            $items[] = new FileItem(
                value: $path,
                url: self::fileUrl($panel->getPath(), $resourceSlug, $recordKey, $field, $index),
                name: $name !== '' ? $name : null,
                mime: UploadSecurity::mimeFromPath($path),
            );
        }

        return $items;
    }

    public function prepareWrite(
        Panel $panel,
        Authenticatable $user,
        string $resourceSlug,
        object $uploadField,
        mixed $submitted,
        mixed $existing,
    ): array {
        if (! $uploadField instanceof FileUpload) {
            throw new InvalidArgumentException('Expected an instance of '.FileUpload::class.'.');
        }

        $fieldName = $uploadField->getName();
        $locale = $panel->getLocale();
        $isMultiple = $uploadField->isMultiple();
        $refusedMsg = UploadSecurity::fileRefusedMessage($locale);

        $items = [];
        if ($submitted === null) {
            $items = [];
        } elseif (is_array($submitted)) {
            if (! $isMultiple || ($submitted !== [] && ! array_is_list($submitted))) {
                self::failField($fieldName, $refusedMsg);
            }
            $items = $submitted;
        } elseif (is_string($submitted)) {
            if ($isMultiple) {
                self::failField($fieldName, $refusedMsg);
            }
            $items = [$submitted];
        } else {
            self::failField($fieldName, $refusedMsg);
        }

        $maxFiles = $isMultiple ? ($uploadField->getMaxFiles() ?? FileUpload::MAX_FILES) : 1;
        if (count($items) > $maxFiles) {
            self::failField($fieldName, UploadSecurity::tooManyFilesMessage($maxFiles, $locale));
        }

        $diskName = $uploadField->getDisk();
        $disk = Storage::disk($diskName);
        $directory = $uploadField->resolveDirectory($resourceSlug);
        $accept = $uploadField->getAcceptedTypes();
        $isImage = $uploadField->isImage();
        $userId = self::userId($user);
        $held = self::storedPaths($existing);

        /** @var list<string> $kept */
        $kept = [];
        /** @var list<array{id: string, target: string}> $copies */
        $copies = [];
        /** @var array<string, bool> $usedStagedIds */
        $usedStagedIds = [];

        foreach ($items as $item) {
            if (! is_string($item) || $item === '') {
                self::failField($fieldName, $refusedMsg);
            }

            if (str_starts_with($item, self::TOKEN_PREFIX)) {
                $id = substr($item, strlen(self::TOKEN_PREFIX));
                if (isset($usedStagedIds[$id])) {
                    self::failField($fieldName, $refusedMsg);
                }

                $note = self::readFreshNote($disk, $id, $panel->getId(), $userId);
                if ($note === null
                    || $note['resource'] !== $resourceSlug
                    || $note['field'] !== $fieldName
                    || UploadSecurity::extensionForMime($note['mime']) === null
                    || ! UploadSecurity::isAcceptedMime($note['mime'], $accept, $isImage)) {
                    self::failField($fieldName, $refusedMsg);
                }

                $usedStagedIds[$id] = true;
                $target = UploadSecurity::generateStoredPath($directory, $note['mime']);
                $copies[] = ['id' => $id, 'target' => $target];
                $kept[] = $target;
            } elseif (in_array($item, $held, true) && ! in_array($item, $kept, true)) {
                $kept[] = $item;
            } else {
                self::failField($fieldName, $refusedMsg);
            }
        }

        /** @var list<string> $removed */
        $removed = [];
        foreach ($held as $oldPath) {
            if (! in_array($oldPath, $kept, true) && UploadSecurity::ownedPath($directory, $oldPath)) {
                $removed[] = $oldPath;
            }
        }

        /** @var list<string> $copiedTargets */
        $copiedTargets = [];
        try {
            foreach ($copies as $copy) {
                self::copyPrivate($disk, UploadSecurity::stagedPath($copy['id']), $copy['target']);
                $copiedTargets[] = $copy['target'];
            }
        } catch (Throwable $e) {
            self::deletePaths($disk, $copiedTargets);
            throw $e;
        }

        $stagedCleanup = [];
        foreach ($copies as $copy) {
            $stagedCleanup[] = UploadSecurity::stagedPath($copy['id']);
            $stagedCleanup[] = UploadSecurity::stagedNotePath($copy['id']);
        }

        $value = $isMultiple ? $kept : ($kept[0] ?? null);

        return [
            'value' => $value,
            'commit' => static function () use ($disk, $stagedCleanup, $removed): void {
                self::deletePaths($disk, array_merge($stagedCleanup, $removed));
            },
            'rollback' => static function () use ($disk, $copiedTargets): void {
                self::deletePaths($disk, $copiedTargets);
            },
        ];
    }

    public function purgeRecordFiles(string $resourceSlug, Model $record, array $uploadFields): void
    {
        foreach ($uploadFields as $field) {
            if (! $field instanceof FileUpload) {
                continue;
            }

            $disk = Storage::disk($field->getDisk());
            $directory = $field->resolveDirectory($resourceSlug);
            $owned = [];

            foreach (self::storedPaths($record->getAttribute($field->getName())) as $path) {
                if (UploadSecurity::ownedPath($directory, $path)) {
                    $owned[] = $path;
                }
            }

            if ($owned !== []) {
                self::deletePaths($disk, $owned);
            }
        }
    }

    /**
     * Stages verified bytes on `$disk` under `tinoleaf-staging/<32-char-id>` with private visibility
     * alongside `<id>.json` metadata.
     *
     * @return array{id: string, name: string, size: int}
     */
    public static function stageBytes(
        Filesystem $disk,
        string $panelId,
        string $userId,
        string $resourceSlug,
        string $fieldName,
        string $mime,
        string $clientFilename,
        string $bytes,
    ): array {
        $id = UploadSecurity::generateStagedId();
        $stagedPath = UploadSecurity::stagedPath($id);
        $notePath = UploadSecurity::stagedNotePath($id);
        $cleanName = UploadSecurity::cleanClientFilename($clientFilename);
        $size = strlen($bytes);

        $note = [
            'panel' => $panelId,
            'user' => $userId,
            'resource' => $resourceSlug,
            'field' => $fieldName,
            'mime' => $mime,
            'name' => $cleanName,
            'size' => $size,
            'at' => CarbonImmutable::now()->getTimestamp(),
        ];

        $noteJson = json_encode($note, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);

        if (! $disk->put($stagedPath, $bytes, ['visibility' => 'private'])) {
            throw new RuntimeException('Could not store staged upload.');
        }

        try {
            if (! $disk->put($notePath, $noteJson, ['visibility' => 'private'])) {
                throw new RuntimeException('Could not store staged upload metadata.');
            }
        } catch (Throwable $e) {
            self::deletePaths($disk, [$stagedPath]);
            throw $e;
        }

        return [
            'id' => $id,
            'name' => $cleanName,
            'size' => $size,
        ];
    }

    /**
     * Reads and verifies the staging note for `$id` owned by `($panelId, $userId)` within the 2-hour TTL.
     *
     * @return array{
     *     panel: string,
     *     user: string,
     *     resource: string,
     *     field: string,
     *     mime: string,
     *     name: string,
     *     size: int,
     *     at: int
     * }|null
     */
    public static function readFreshNote(
        Filesystem $disk,
        string $id,
        string $panelId,
        string $userId,
    ): ?array {
        if (! UploadSecurity::isValidStagedId($id)) {
            return null;
        }

        $notePath = UploadSecurity::stagedNotePath($id);
        $stagedPath = UploadSecurity::stagedPath($id);

        try {
            if (! $disk->exists($notePath) || ! $disk->exists($stagedPath)) {
                return null;
            }
            $raw = $disk->get($notePath);
        } catch (Throwable) {
            return null;
        }

        if (! is_string($raw) || $raw === '') {
            return null;
        }

        $decoded = json_decode($raw, true);
        if (! is_array($decoded)) {
            return null;
        }

        $panel = $decoded['panel'] ?? null;
        $user = $decoded['user'] ?? null;
        $resource = $decoded['resource'] ?? null;
        $field = $decoded['field'] ?? null;
        $mime = $decoded['mime'] ?? null;
        $name = $decoded['name'] ?? null;
        $size = $decoded['size'] ?? null;
        $at = $decoded['at'] ?? null;

        if (! is_string($panel)
            || ! is_string($user)
            || ! is_string($resource)
            || ! is_string($field)
            || ! is_string($mime)
            || ! is_string($name)
            || (! is_int($size) && ! is_float($size))
            || (! is_int($at) && ! is_float($at))) {
            return null;
        }

        $atInt = (int) $at;
        $now = CarbonImmutable::now()->getTimestamp();
        if ($atInt <= 0 || ($now - $atInt) >= UploadSecurity::STAGED_TTL_SECONDS) {
            return null;
        }

        if ($panel !== $panelId || $user !== $userId) {
            return null;
        }

        return [
            'panel' => $panel,
            'user' => $user,
            'resource' => $resource,
            'field' => $field,
            'mime' => $mime,
            'name' => $name,
            'size' => (int) $size,
            'at' => $atInt,
        ];
    }

    /**
     * Extracts normalized non-empty stored file paths from a scalar, JSON array string, or list attribute.
     *
     * @return list<string>
     */
    public static function storedPaths(mixed $stored): array
    {
        if ($stored === null) {
            return [];
        }

        if (is_string($stored)) {
            $trimmed = trim($stored);
            if ($trimmed === '') {
                return [];
            }
            if (str_starts_with($trimmed, '[')) {
                try {
                    $decoded = json_decode($trimmed, false, 512, JSON_THROW_ON_ERROR);
                    if (is_array($decoded)) {
                        $stored = $decoded;
                    } else {
                        return [$trimmed];
                    }
                } catch (JsonException) {
                    return [$trimmed];
                }
            } else {
                return [$trimmed];
            }
        } elseif ($stored instanceof Traversable) {
            $stored = iterator_to_array($stored, false);
        }

        if (! is_array($stored)) {
            return [];
        }

        $paths = [];
        foreach ($stored as $item) {
            if (is_string($item) && $item !== '') {
                $paths[] = $item;
            }
        }

        return $paths;
    }

    public static function fileUrl(
        string $panelPath,
        string $resourceSlug,
        string $recordKey,
        string $field,
        int $index = 0,
    ): string {
        $base = rtrim($panelPath, '/')."/_files/{$resourceSlug}/".rawurlencode($recordKey)."/{$field}";

        return $index > 0 ? "{$base}?index={$index}" : $base;
    }

    public static function userId(Authenticatable $user): string
    {
        $id = $user->getAuthIdentifier();

        return is_string($id) || is_int($id) ? (string) $id : '';
    }

    /**
     * Finds the declared `FileUpload` field named `$fieldName` on `$resourceClass`, or null if absent.
     *
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     */
    public static function findUploadField(string $resourceClass, string $fieldName): ?FileUpload
    {
        if (! ResourceInspector::hasDeclaredForm($resourceClass)) {
            return null;
        }

        foreach ($resourceClass::form(Form::make())->allFields() as $field) {
            if ($field instanceof FileUpload && $field->getName() === $fieldName) {
                return $field;
            }
        }

        return null;
    }

    /**
     * Returns every unique storage disk name declared across `FileUpload` fields of `$panel`.
     *
     * @return list<string>
     */
    public static function panelDisks(Panel $panel): array
    {
        $disks = [];
        foreach ($panel->getResources() as $resourceClass) {
            if (! ResourceInspector::hasDeclaredForm($resourceClass)) {
                continue;
            }

            foreach ($resourceClass::form(Form::make())->allFields() as $field) {
                if ($field instanceof FileUpload) {
                    $disk = $field->getDisk();
                    if (! in_array($disk, $disks, true)) {
                        $disks[] = $disk;
                    }
                }
            }
        }

        return $disks;
    }

    private static function copyPrivate(Filesystem $disk, string $from, string $to): void
    {
        $stream = $disk->readStream($from);
        if (! is_resource($stream)) {
            throw new RuntimeException("Could not read staged upload `{$from}`.");
        }

        try {
            $ok = $disk->put($to, $stream, ['visibility' => 'private']);
        } finally {
            self::closeStream($stream);
        }

        if (! $ok) {
            throw new RuntimeException("Could not copy staged upload to `{$to}`.");
        }
    }

    private static function closeStream(mixed $stream): void
    {
        if (is_resource($stream)) {
            fclose($stream);
        }
    }

    /**
     * @param  list<string>  $paths
     */
    private static function deletePaths(Filesystem $disk, array $paths): void
    {
        foreach (array_values(array_unique($paths)) as $path) {
            try {
                if ($disk->exists($path)) {
                    $disk->delete($path);
                }
            } catch (Throwable $e) {
                Log::warning('tinoleaf: could not remove a file', [
                    'path' => $path,
                    'error' => $e->getMessage(),
                ]);
            }
        }
    }

    private static function failField(string $fieldName, string $message): never
    {
        throw ValidationException::withMessages([$fieldName => [$message]]);
    }
}
