<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Console;

use Carbon\CarbonImmutable;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Storage;
use Tinoleaf\Forms\Components\FileUpload;
use Tinoleaf\Forms\Form;
use Tinoleaf\Panel;
use Tinoleaf\Resource;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Table;
use Tinoleaf\TinoleafManager;
use Tinoleaf\Uploads\UploadSecurity;

final class PruneUploadsCommandTest extends ConsoleTestCase
{
    protected function tearDown(): void
    {
        CarbonImmutable::setTestNow();
        parent::tearDown();
    }

    public function test_rejects_hours_below_two_non_integer_and_invalid_lang(): void
    {
        foreach (['1', '0', '-2', 'abc'] as $badHours) {
            $this->artisan('tinoleaf:prune-uploads', ['--hours' => $badHours])
                ->expectsOutputToContain('--hours phải từ 2 trở lên')
                ->assertExitCode(1);
        }

        $this->artisan('tinoleaf:prune-uploads', ['--hours' => '1', '--lang' => 'en'])
            ->expectsOutputToContain('--hours must be 2 or more')
            ->assertExitCode(1);

        $this->artisan('tinoleaf:prune-uploads', ['--lang' => 'fr'])
            ->expectsOutputToContain('--lang must be vi or en')
            ->assertExitCode(1);
    }

    public function test_prunes_every_disk_declared_by_file_upload_fields_and_preserves_fresh_files(): void
    {
        $now = CarbonImmutable::create(2026, 12, 21, 12, 0, 0, 'UTC');
        CarbonImmutable::setTestNow($now);

        $local = Storage::fake('local');
        $archive = Storage::fake('archive_disk');

        $this->app->make(TinoleafManager::class)->registerPanel(
            Panel::make('admin')
                ->path('/admin')
                ->access(static fn (): bool => true)
                ->resource(PruneCmdAlbumResource::class),
        );

        $oldLocalId = str_repeat('A', 32);
        $freshLocalId = str_repeat('B', 32);
        $oldArchiveId = str_repeat('C', 32);
        $freshArchiveId = str_repeat('D', 32);

        $local->put(UploadSecurity::stagedPath($oldLocalId), 'old-local');
        $local->put(UploadSecurity::stagedNotePath($oldLocalId), json_encode(['at' => $now->subHours(7)->getTimestamp()], JSON_THROW_ON_ERROR));

        $local->put(UploadSecurity::stagedPath($freshLocalId), 'fresh-local');
        $local->put(UploadSecurity::stagedNotePath($freshLocalId), json_encode(['at' => $now->subMinutes(30)->getTimestamp()], JSON_THROW_ON_ERROR));

        // Stored non-staging file must never be deleted.
        $local->put('products/covers/kept.png', 'permanent');

        $archive->put(UploadSecurity::stagedPath($oldArchiveId), 'old-archive');
        $archive->put(UploadSecurity::stagedNotePath($oldArchiveId), json_encode(['at' => $now->subHours(8)->getTimestamp()], JSON_THROW_ON_ERROR));

        $archive->put(UploadSecurity::stagedPath($freshArchiveId), 'fresh-archive');
        $archive->put(UploadSecurity::stagedNotePath($freshArchiveId), json_encode(['at' => $now->subHours(1)->getTimestamp()], JSON_THROW_ON_ERROR));

        $this->artisan('tinoleaf:prune-uploads')
            ->expectsOutputToContain('Đã xoá 1 tệp tạm cũ hơn 6 giờ trên đĩa local.')
            ->expectsOutputToContain('Đã xoá 1 tệp tạm cũ hơn 6 giờ trên đĩa archive_disk.')
            ->assertSuccessful();

        $this->assertFalse($local->exists(UploadSecurity::stagedPath($oldLocalId)));
        $this->assertFalse($local->exists(UploadSecurity::stagedNotePath($oldLocalId)));
        $this->assertTrue($local->exists(UploadSecurity::stagedPath($freshLocalId)));
        $this->assertTrue($local->exists(UploadSecurity::stagedNotePath($freshLocalId)));
        $this->assertTrue($local->exists('products/covers/kept.png'));

        $this->assertFalse($archive->exists(UploadSecurity::stagedPath($oldArchiveId)));
        $this->assertFalse($archive->exists(UploadSecurity::stagedNotePath($oldArchiveId)));
        $this->assertTrue($archive->exists(UploadSecurity::stagedPath($freshArchiveId)));
        $this->assertTrue($archive->exists(UploadSecurity::stagedNotePath($freshArchiveId)));
    }

    public function test_explicit_disk_prunes_only_target_disk_and_honors_two_hour_cutoff(): void
    {
        $now = CarbonImmutable::create(2026, 12, 21, 12, 0, 0, 'UTC');
        CarbonImmutable::setTestNow($now);

        $local = Storage::fake('local');
        $archive = Storage::fake('archive_disk');

        $oldLocalId = str_repeat('E', 32);
        $expiredArchiveId = str_repeat('F', 32);
        $validArchiveId = str_repeat('G', 32);

        $local->put(UploadSecurity::stagedPath($oldLocalId), 'untouched-local');
        $local->put(UploadSecurity::stagedNotePath($oldLocalId), json_encode(['at' => $now->subHours(10)->getTimestamp()], JSON_THROW_ON_ERROR));

        // 2h + 1s old -> removed when --hours=2
        $archive->put(UploadSecurity::stagedPath($expiredArchiveId), 'expired');
        $archive->put(UploadSecurity::stagedNotePath($expiredArchiveId), json_encode(['at' => $now->subSeconds(7201)->getTimestamp()], JSON_THROW_ON_ERROR));

        // 2h - 10s old -> kept when --hours=2
        $archive->put(UploadSecurity::stagedPath($validArchiveId), 'valid');
        $archive->put(UploadSecurity::stagedNotePath($validArchiveId), json_encode(['at' => $now->subSeconds(7190)->getTimestamp()], JSON_THROW_ON_ERROR));

        $this->artisan('tinoleaf:prune-uploads', [
            '--hours' => '2',
            '--disk' => 'archive_disk',
            '--lang' => 'en',
        ])
            ->expectsOutputToContain('Removed 1 staged files older than 2 hours from the archive_disk disk.')
            ->assertSuccessful();

        $this->assertTrue($local->exists(UploadSecurity::stagedPath($oldLocalId)));
        $this->assertFalse($archive->exists(UploadSecurity::stagedPath($expiredArchiveId)));
        $this->assertFalse($archive->exists(UploadSecurity::stagedNotePath($expiredArchiveId)));
        $this->assertTrue($archive->exists(UploadSecurity::stagedPath($validArchiveId)));
        $this->assertTrue($archive->exists(UploadSecurity::stagedNotePath($validArchiveId)));
    }

    public function test_falls_back_to_local_disk_handles_missing_dir_orphans_and_mtime_fallback(): void
    {
        $local = Storage::fake('local');

        // Staging folder does not exist yet -> clean 0 removed.
        $this->artisan('tinoleaf:prune-uploads')
            ->expectsOutputToContain('Đã xoá 0 tệp tạm cũ hơn 6 giờ trên đĩa local.')
            ->assertSuccessful();

        // Advance test clock 10 hours ahead of real file mtime so corrupt/missing sidecars fall back to lastModified and get pruned.
        $future = CarbonImmutable::now()->addHours(10);
        CarbonImmutable::setTestNow($future);

        $orphanBinId = str_repeat('H', 32);
        $orphanNoteId = str_repeat('I', 32);

        $local->put(UploadSecurity::stagedPath($orphanBinId), 'no-json-sidecar');
        $local->put(UploadSecurity::stagedNotePath($orphanNoteId), '{broken-json');

        $this->artisan('tinoleaf:prune-uploads', ['--lang' => 'en'])
            ->expectsOutputToContain('Removed 2 staged files older than 6 hours from the local disk.')
            ->assertSuccessful();

        $this->assertFalse($local->exists(UploadSecurity::stagedPath($orphanBinId)));
        $this->assertFalse($local->exists(UploadSecurity::stagedNotePath($orphanNoteId)));
    }
}

final class PruneCmdAllowPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return true;
    }

    public function view(Authenticatable $user, Model $record): bool
    {
        return true;
    }

    public function create(Authenticatable $user): bool
    {
        return true;
    }

    public function update(Authenticatable $user, Model $record): bool
    {
        return true;
    }

    public function delete(Authenticatable $user, Model $record): bool
    {
        return true;
    }
}

final class PruneCmdAlbum extends Model
{
    protected $table = 'prune_albums';
}

final class PruneCmdAlbumResource extends Resource
{
    protected static string $model = PruneCmdAlbum::class;

    protected static ?string $slug = 'albums';

    protected static ?string $policy = PruneCmdAllowPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return PruneCmdAlbum::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('title'));
    }

    public static function form(Form $form): Form
    {
        return $form
            ->field(FileUpload::make('cover')->image())
            ->field(FileUpload::make('attachment')->acceptedTypes('application/pdf')->disk('archive_disk'));
    }
}
