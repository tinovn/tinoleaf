<?php

declare(strict_types=1);

namespace Tinoleaf\Console;

use Carbon\CarbonImmutable;
use Illuminate\Console\Command;
use Illuminate\Contracts\Filesystem\Filesystem;
use Illuminate\Support\Facades\Storage;
use InvalidArgumentException;
use Throwable;
use Tinoleaf\Check\ResourceInspector;
use Tinoleaf\Console\Support\Lang;
use Tinoleaf\Forms\Components\Field;
use Tinoleaf\Forms\Components\FileUpload;
use Tinoleaf\Forms\Components\Repeater;
use Tinoleaf\Forms\Form;
use Tinoleaf\Tinoleaf;
use Tinoleaf\Uploads\UploadSecurity;

/**
 * tinoleaf:prune-uploads {--hours=6} {--disk=} {--lang=vi}: removes staged files in
 * `tinoleaf-staging/` (and their `.json` sidecars) that were never saved on a record.
 * When `--disk` is omitted, prunes every disk declared by `FileUpload` fields across registered panels
 * (falling back to `local` when none are declared).
 */
final class PruneUploadsCommand extends Command
{
    public const int MIN_HOURS = 2;

    protected $signature = 'tinoleaf:prune-uploads
        {--hours=6 : Hours after which a staged file goes (at least 2)}
        {--disk= : Specific disk to prune (defaults to every disk used by FileUpload fields, or local)}
        {--lang=vi : Language of messages (vi or en)}';

    protected $description = 'Remove staged uploads that no record took';

    public function handle(): int
    {
        try {
            $lang = Lang::parse((string) $this->option('lang'));
        } catch (InvalidArgumentException $e) {
            $this->error($e->getMessage());

            return self::FAILURE;
        }

        $hours = filter_var($this->option('hours'), FILTER_VALIDATE_INT);
        if (! is_int($hours) || $hours < self::MIN_HOURS) {
            $this->error($lang->pick(
                '--hours phải từ 2 trở lên: một tệp tạm còn dùng được trong 2 giờ.',
                '--hours must be 2 or more: a staged file can still be used for 2 hours.',
            ));

            return self::FAILURE;
        }

        $disks = $this->resolveDisks();
        $cutoff = CarbonImmutable::now()->getTimestamp() - ($hours * 3600);

        foreach ($disks as $diskName) {
            try {
                $removed = $this->pruneDisk(Storage::disk($diskName), $cutoff);
            } catch (Throwable $e) {
                $this->error($lang->pick(
                    "Không dọn được đĩa {$diskName}: {$e->getMessage()}",
                    "Could not prune disk {$diskName}: {$e->getMessage()}",
                ));

                return self::FAILURE;
            }

            $this->info($lang->pick(
                "Đã xoá {$removed} tệp tạm cũ hơn {$hours} giờ trên đĩa {$diskName}.",
                "Removed {$removed} staged files older than {$hours} hours from the {$diskName} disk.",
            ));
        }

        return self::SUCCESS;
    }

    /** @return list<string> */
    private function resolveDisks(): array
    {
        $explicit = $this->option('disk');
        if (is_string($explicit) && trim($explicit) !== '') {
            return [trim($explicit)];
        }

        $disks = [];
        foreach (Tinoleaf::panels() as $panel) {
            foreach ($panel->getResources() as $resourceClass) {
                if (! ResourceInspector::hasDeclaredForm($resourceClass)) {
                    continue;
                }

                try {
                    $form = $resourceClass::form(Form::make());
                } catch (Throwable) {
                    continue;
                }

                $this->collectDisksFromFields($form->allFields(), $disks);
            }
        }

        if ($disks === []) {
            return [FileUpload::DEFAULT_DISK];
        }

        return array_values(array_unique($disks));
    }

    /**
     * @param  list<Field>  $fields
     * @param  list<string>  $disks
     */
    private function collectDisksFromFields(array $fields, array &$disks): void
    {
        foreach ($fields as $field) {
            if ($field instanceof FileUpload) {
                $disks[] = $field->getDisk();
            } elseif ($field instanceof Repeater) {
                $this->collectDisksFromFields($field->getFields(), $disks);
            }
        }
    }

    private function pruneDisk(Filesystem $storage, int $cutoff): int
    {
        $stagingDir = UploadSecurity::STAGING_DIRECTORY;
        if (! $storage->directoryExists($stagingDir)) {
            return 0;
        }

        $ids = [];
        foreach ($storage->files($stagingDir) as $path) {
            $base = str_ends_with($path, '.json') ? substr($path, 0, -5) : $path;
            $ids[$base] = true;
        }

        $removed = 0;
        foreach (array_keys($ids) as $base) {
            if (self::stagedAt($storage, $base) >= $cutoff) {
                continue;
            }

            foreach ([$base, $base.'.json'] as $path) {
                if ($storage->exists($path)) {
                    $storage->delete($path);
                }
            }
            $removed++;
        }

        return $removed;
    }

    /**
     * Timestamp when a file was staged: its `.json` sidecar's `at` field, falling back to
     * the file's or sidecar's last-modified time.
     */
    private static function stagedAt(Filesystem $storage, string $base): int
    {
        $notePath = $base.'.json';
        if ($storage->exists($notePath)) {
            $raw = $storage->get($notePath);
            if (is_string($raw)) {
                $decoded = json_decode($raw, true);
                if (
                    is_array($decoded)
                    && isset($decoded['at'])
                    && (is_int($decoded['at']) || is_float($decoded['at']))
                    && (int) $decoded['at'] > 0
                ) {
                    return (int) $decoded['at'];
                }
            }
        }

        foreach ([$base, $notePath] as $path) {
            if (! $storage->exists($path)) {
                continue;
            }
            try {
                return $storage->lastModified($path);
            } catch (Throwable) {
                continue;
            }
        }

        return 0;
    }
}
