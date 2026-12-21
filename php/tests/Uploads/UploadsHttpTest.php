<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Uploads;

use Carbon\CarbonImmutable;
use Illuminate\Cache\RateLimiter;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Foundation\Auth\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Tinoleaf\Forms\Components\FileUpload;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Form;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Tables\Columns\ImageColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;
use Tinoleaf\Uploads\UploadSecurity;

/**
 * HTTP integration tests for `_uploads` and `_files` ported from `go/uploads_test.go`.
 */
final class UploadsHttpTest extends TestCase
{
    private const string PDF_BYTES = "%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n";

    protected function setUp(): void
    {
        parent::setUp();

        CarbonImmutable::setTestNow();
        Storage::fake('local');

        Schema::create('uh_albums', static function ($table): void {
            $table->id();
            $table->string('title');
            $table->string('cover')->nullable();
            $table->json('scans')->nullable();
            $table->unsignedBigInteger('owner_id');
            $table->timestamps();
        });

        Schema::create('uh_trashed_docs', static function ($table): void {
            $table->id();
            $table->string('title');
            $table->string('attachment')->nullable();
            $table->softDeletes();
        });

        $this->registerPanel(
            Panel::make('admin')
                ->path('/admin')
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
                ->resources([UhAlbumResource::class, UhTrashedDocResource::class]),
            Panel::make('warehouse')
                ->path('/warehouse')
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
                ->resources([UhAlbumResource::class]),
        );
    }

    protected function tearDown(): void
    {
        CarbonImmutable::setTestNow();

        parent::tearDown();
    }

    public function test_an_image_goes_through_staging_to_the_record_and_back(): void
    {
        [$owner] = $this->users();
        $disk = Storage::disk('local');
        $png = self::pngOf(640, 480);

        $res = $this->stageFile($owner, '/admin/_uploads/albums/cover', $png, 'bìa "mới".png');
        $res->assertOk();
        $body = (string) $res->getContent();
        JsonSchema::assert('FileItem', $body);

        /** @var array{value: string, url: string, name: string, mime: string, size: int} $item */
        $item = json_decode($body, true, 512, JSON_THROW_ON_ERROR);
        $this->assertStringStartsWith('upload:', $item['value']);
        $id = substr($item['value'], 7);
        $this->assertSame(32, strlen($id));
        $this->assertSame('/admin/_uploads/'.$id, $item['url']);
        $this->assertSame('image/png', $item['mime']);
        $this->assertSame(strlen($png), $item['size']);

        $preview = $this->actingAs($owner)->get($item['url']);
        $preview->assertOk()
            ->assertHeader('Content-Type', 'image/png')
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('Content-Security-Policy', UploadSecurity::FILE_CONTENT_SECURITY_POLICY);
        $this->assertStringStartsWith('inline;', (string) $preview->headers->get('Content-Disposition'));
        $this->assertStringContainsString('no-store', (string) $preview->headers->get('Cache-Control'));
        $this->assertSame($png, $this->responseBytes($preview));

        $saved = $this->actingAs($owner)->postJson('/admin/_records/albums', [
            'title' => 'Tết',
            'cover' => $item['value'],
        ]);
        $saved->assertCreated();
        JsonSchema::assert('Saved', (string) $saved->getContent());
        $key = (string) $saved->json('key');

        $recRes = $this->actingAs($owner)->getJson('/admin/_records/albums/'.$key);
        $recRes->assertOk();
        JsonSchema::assert('Record', (string) $recRes->getContent());
        $path = (string) $recRes->json('data.cover');
        $this->assertStringStartsWith('tinoleaf/albums/cover/', $path);
        $this->assertStringEndsWith('.png', $path);
        $this->assertTrue(UploadSecurity::ownedPath('tinoleaf/albums/cover', $path));

        $fileUrl = '/admin/_files/albums/'.$key.'/cover';
        $files = $recRes->json('files.cover');
        $this->assertIsArray($files);
        $this->assertCount(1, $files);
        $this->assertSame($fileUrl, $files[0]['url']);
        $this->assertSame($path, $files[0]['value']);
        $this->assertSame('image/png', $files[0]['mime']);

        $file = $this->actingAs($owner)->get($fileUrl);
        $file->assertOk()
            ->assertHeader('Content-Type', 'image/png')
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('Content-Security-Policy', UploadSecurity::FILE_CONTENT_SECURITY_POLICY);
        $this->assertStringStartsWith('inline;', (string) $file->headers->get('Content-Disposition'));
        $this->assertSame($png, $this->responseBytes($file));

        $disk->assertExists($path);
        // The staged copy and its sidecar note are gone, so the id cannot be used twice.
        $disk->assertMissing('tinoleaf-staging/'.$id);
        $disk->assertMissing('tinoleaf-staging/'.$id.'.json');
        $gone = $this->actingAs($owner)->getJson($item['url']);
        $gone->assertNotFound();
        JsonSchema::assert('Error', (string) $gone->getContent());

        $rows = $this->actingAs($owner)->getJson('/admin/_rows/albums');
        $rows->assertOk();
        JsonSchema::assert('Rows', (string) $rows->getContent());
        $this->assertSame($fileUrl, $rows->json('data.0.media.cover'));
        $this->assertSame($path, $rows->json('data.0.cover'));
    }

    public function test_scripts_and_disguises_are_refused(): void
    {
        [$owner] = $this->users();
        $coverUrl = '/admin/_uploads/albums/cover';
        $svg = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>';

        foreach ([
            [$coverUrl, $svg, 'avatar.png'],
            ['/admin/_uploads/albums/scans', $svg, 'scan.pdf'],
            [$coverUrl, '<!DOCTYPE html><html><body><script>alert(1)</script></body></html>', 'a.png'],
            [$coverUrl, '<?php system($_GET["c"]); ?>', 'shell.png'],
            [$coverUrl, '<html>'.self::pngOf(2, 2), 'polyglot.png'],
            [$coverUrl, self::PDF_BYTES, 'a.png'],
        ] as [$endpoint, $payload, $name]) {
            $refused = $this->stageFile($owner, $endpoint, $payload, $name);
            $refused->assertStatus(415);
            JsonSchema::assert('Error', (string) $refused->getContent());
        }

        $tooBig = $this->stageFile($owner, $coverUrl, self::pngOf(10, 10).str_repeat("\x00", 70 * 1024), 'a.png');
        $tooBig->assertStatus(413);
        JsonSchema::assert('Error', (string) $tooBig->getContent());

        $tooWide = $this->stageFile($owner, $coverUrl, self::pngOf(9000, 10), 'a.png');
        $tooWide->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $tooWide->getContent());
        $this->assertNotEmpty($tooWide->json('errors.file'));

        $wrongField = $this->actingAs($owner)->post($coverUrl, [
            'other' => UploadedFile::fake()->createWithContent('a.png', self::pngOf(1, 1)),
        ], ['Accept' => 'application/json']);
        $wrongField->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $wrongField->getContent());
        $this->assertNotEmpty($wrongField->json('errors.file'));

        $notUploadField = $this->stageFile($owner, '/admin/_uploads/albums/title', self::pngOf(1, 1), 'a.png');
        $notUploadField->assertNotFound();
        JsonSchema::assert('Error', (string) $notUploadField->getContent());

        $noResource = $this->stageFile($owner, '/admin/_uploads/nope/cover', self::pngOf(1, 1), 'a.png');
        $noResource->assertNotFound();
        JsonSchema::assert('Error', (string) $noResource->getContent());
    }

    public function test_a_record_takes_only_its_users_staging_or_its_own_paths(): void
    {
        [$owner, $other] = $this->users();

        $theirs = $this->stagedToken($other, 'cover', self::pngOf(1, 1));
        $scan = $this->stagedToken($owner, 'scans', self::pngOf(1, 1));
        $mine = $this->stagedToken($owner, 'cover', self::pngOf(2, 2));

        CarbonImmutable::setTestNow('2026-12-21 10:00:00');
        $expired = $this->stagedToken($owner, 'cover', self::pngOf(1, 1));
        CarbonImmutable::setTestNow('2026-12-21 12:00:01');

        // Re-stage fresh tokens at the current timestamp.
        $theirs = $this->stagedToken($other, 'cover', self::pngOf(1, 1));
        $scan = $this->stagedToken($owner, 'scans', self::pngOf(1, 1));
        $mine = $this->stagedToken($owner, 'cover', self::pngOf(2, 2));

        $theirSaved = $this->actingAs($other)->postJson('/admin/_records/albums', [
            'title' => 'B',
            'cover' => $theirs,
        ])->assertCreated();
        $theirKey = (string) $theirSaved->json('key');
        $theirPath = (string) $this->actingAs($other)
            ->getJson('/admin/_records/albums/'.$theirKey)
            ->assertOk()
            ->json('data.cover');

        foreach ([
            $theirs,
            $scan,
            $expired,
            'upload:00000000000000000000000000000000',
            '../../.env',
            $theirPath,
            [$mine],
            12,
        ] as $badCover) {
            $badRes = $this->actingAs($owner)->postJson('/admin/_records/albums', [
                'title' => 'A',
                'cover' => $badCover,
            ]);
            $badRes->assertStatus(422);
            JsonSchema::assert('ValidationError', (string) $badRes->getContent());
            $this->assertNotEmpty($badRes->json('errors.cover'));
        }

        $tooMany = [
            $scan,
            $this->stagedToken($owner, 'scans', self::pngOf(1, 1)),
            $this->stagedToken($owner, 'scans', self::pngOf(1, 1)),
        ];
        $tooManyRes = $this->actingAs($owner)->postJson('/admin/_records/albums', [
            'title' => 'A',
            'scans' => $tooMany,
        ]);
        $tooManyRes->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $tooManyRes->getContent());
        $this->assertNotEmpty($tooManyRes->json('errors.scans'));

        // Failing validation on `title` rolls back the copied file while keeping `$mine` staged for retry.
        $missingTitle = $this->actingAs($owner)->postJson('/admin/_records/albums', [
            'title' => '',
            'cover' => $mine,
        ]);
        $missingTitle->assertStatus(422);
        $this->assertSame(1, UhAlbumModel::query()->count());

        // `$mine` is still the owner's to use.
        $mySaved = $this->actingAs($owner)->postJson('/admin/_records/albums', [
            'title' => 'A',
            'cover' => $mine,
        ])->assertCreated();
        $myKey = (string) $mySaved->json('key');
        $myPath = (string) $this->actingAs($owner)
            ->getJson('/admin/_records/albums/'.$myKey)
            ->assertOk()
            ->json('data.cover');

        // Keeping the record's own path is fine; another record's path is refused.
        $this->actingAs($owner)->patchJson('/admin/_records/albums/'.$myKey, [
            'title' => 'A2',
            'cover' => $myPath,
        ])->assertOk();

        $stealPatch = $this->actingAs($owner)->patchJson('/admin/_records/albums/'.$myKey, [
            'cover' => $theirPath,
        ]);
        $stealPatch->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $stealPatch->getContent());
    }

    public function test_files_follow_the_record_policy(): void
    {
        [$owner, $other, $viewer, $staff] = $this->users();

        $cover = $this->stagedToken($owner, 'cover', self::pngOf(1, 1));
        $stagedId = substr($cover, 7);
        $this->actingAs($other)->getJson('/admin/_uploads/'.$stagedId)->assertNotFound();

        $saved = $this->actingAs($owner)->postJson('/admin/_records/albums', [
            'title' => 'A',
            'cover' => $cover,
        ])->assertCreated();
        $key = (string) $saved->json('key');
        $url = '/admin/_files/albums/'.$key.'/cover';

        $this->actingAs($owner)->get($url)->assertOk();
        $this->actingAs($other)->getJson($url)->assertNotFound();
        $this->actingAs($viewer)->getJson($url)->assertForbidden();
        // 403 beats 422 on malformed `?index=` when user lacks permission.
        $this->actingAs($viewer)->getJson($url.'?index=abc')->assertForbidden();
        $this->actingAs($owner)->getJson($url.'?index=1')->assertNotFound();
        $badIndex = $this->actingAs($owner)->getJson($url.'?index=abc');
        $badIndex->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $badIndex->getContent());
        $this->actingAs($owner)->getJson('/admin/_files/albums/'.$key.'/title')->assertNotFound();

        // Guest check (fresh test client without authenticated user).
        $this->app['auth']->forgetGuards();
        $this->getJson($url)->assertUnauthorized();

        // A path written directly to the database outside Tinoleaf's 40-char owned format is never served.
        Storage::disk('local')->put('tinoleaf/x.png', self::pngOf(1, 1));
        foreach ([
            'tinoleaf/albums/cover/../../../.env',
            'tinoleaf/albums/cover/'.str_repeat('A', 40).'.png/../../x.png',
            'tinoleaf/x.png',
        ] as $oddPath) {
            $odd = UhAlbumModel::query()->create([
                'title' => 'Lạ',
                'cover' => $oddPath,
                'owner_id' => $owner->id,
            ]);
            $this->actingAs($owner)
                ->getJson('/admin/_files/albums/'.$odd->getKey().'/cover')
                ->assertNotFound();
        }

        // Uploading checks `create` (or `update(record)`) BEFORE inspecting payload size/MIME (`403` beats `413`/`415`/`422`).
        $oversizeSvg = '<svg>'.str_repeat('x', 80 * 1024).'</svg>';
        $this->stageFile($viewer, '/admin/_uploads/albums/cover', $oversizeSvg, 'a.svg')->assertForbidden();
        $this->stageFile($staff, '/admin/_uploads/albums/cover', $oversizeSvg, 'a.svg')->assertForbidden();
        $this->actingAs($staff)->post('/admin/_uploads/albums/cover', [], ['Accept' => 'application/json'])->assertForbidden();

        $this->stageFile($other, '/admin/_uploads/albums/cover?record='.$key, self::pngOf(1, 1), 'a.png')->assertNotFound();
        $this->stageFile($owner, '/admin/_uploads/albums/cover?record='.$key, self::pngOf(1, 1), 'a.png')->assertOk();

        // Upload rate limit: 30 per 10 minutes per user -> 429 + Retry-After.
        /** @var RateLimiter $limiter */
        $limiter = $this->app->make(RateLimiter::class);
        $rateKey = sprintf('tinoleaf:admin:upload:%s', (string) $owner->getAuthIdentifier());
        $limiter->clear($rateKey);
        for ($i = 0; $i < 30; $i++) {
            $this->stageFile($owner, '/admin/_uploads/albums/cover', self::pngOf(1, 1), 'a.png')->assertOk();
        }
        $throttled = $this->stageFile($owner, '/admin/_uploads/albums/cover', self::pngOf(1, 1), 'a.png');
        $throttled->assertStatus(429)->assertHeader('Retry-After');
        JsonSchema::assert('Error', (string) $throttled->getContent());
    }

    public function test_documents_download_and_old_files_go(): void
    {
        [$owner] = $this->users();
        $disk = Storage::disk('local');

        $pdfRes = $this->stageFile($owner, '/admin/_uploads/albums/scans', self::PDF_BYTES, 'hoá đơn.pdf');
        $pdfRes->assertOk();
        JsonSchema::assert('FileItem', (string) $pdfRes->getContent());
        /** @var array{value: string, url: string} $pdfItem */
        $pdfItem = json_decode((string) $pdfRes->getContent(), true, 512, JSON_THROW_ON_ERROR);

        $stagedPdf = $this->actingAs($owner)->get($pdfItem['url']);
        $stagedPdf->assertOk();
        $stagedDisp = (string) $stagedPdf->headers->get('Content-Disposition');
        $this->assertStringStartsWith('attachment;', $stagedDisp);
        $this->assertStringContainsString("filename*=UTF-8''ho%C3%A1%20%C4%91%C6%A1n.pdf", $stagedDisp);

        $imageToken = $this->stagedToken($owner, 'scans', self::pngOf(3, 3));
        $coverToken = $this->stagedToken($owner, 'cover', self::pngOf(1, 1));

        $saved = $this->actingAs($owner)->postJson('/admin/_records/albums', [
            'title' => 'A',
            'cover' => $coverToken,
            'scans' => [$pdfItem['value'], $imageToken],
        ])->assertCreated();
        $key = (string) $saved->json('key');

        $record = $this->actingAs($owner)->getJson('/admin/_records/albums/'.$key)->assertOk();
        JsonSchema::assert('Record', (string) $record->getContent());
        /** @var list<string> $scans */
        $scans = $record->json('data.scans');
        $this->assertCount(2, $scans);
        $this->assertStringStartsWith('albums/scans/', $scans[0]);
        $this->assertStringEndsWith('.pdf', $scans[0]);
        $this->assertSame('/admin/_files/albums/'.$key.'/scans?index=1', $record->json('files.scans.1.url'));

        $download = $this->actingAs($owner)->get('/admin/_files/albums/'.$key.'/scans');
        $download->assertOk()
            ->assertHeader('Content-Type', 'application/pdf')
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('Content-Security-Policy', UploadSecurity::FILE_CONTENT_SECURITY_POLICY);
        $this->assertStringStartsWith('attachment;', (string) $download->headers->get('Content-Disposition'));

        $shown = $this->actingAs($owner)->get('/admin/_files/albums/'.$key.'/scans?index=1');
        $shown->assertOk();
        $this->assertStringStartsWith('inline;', (string) $shown->headers->get('Content-Disposition'));

        $this->actingAs($owner)->getJson('/admin/_files/albums/'.$key.'/scans?index=2')->assertNotFound();

        // Dropping a scan and replacing the cover removes detached files once the update commits.
        $oldCover = (string) $record->json('data.cover');
        $newCoverToken = $this->stagedToken($owner, 'cover', self::pngOf(4, 4));
        $this->actingAs($owner)->patchJson('/admin/_records/albums/'.$key, [
            'cover' => $newCoverToken,
            'scans' => [$scans[1]],
        ])->assertOk();

        $disk->assertMissing($oldCover);
        $disk->assertMissing($scans[0]);
        $disk->assertExists($scans[1]);

        // Permanent deletion removes the record's remaining owned files.
        $coverNow = (string) $this->actingAs($owner)
            ->getJson('/admin/_records/albums/'.$key)
            ->assertOk()
            ->json('data.cover');
        $this->actingAs($owner)->deleteJson('/admin/_records/albums/'.$key)->assertNoContent();
        $disk->assertMissing($coverNow);
        $disk->assertMissing($scans[1]);

        // Soft-deleting keeps files on disk until `force_delete` commits.
        $docStage = $this->stageFile($owner, '/admin/_uploads/trashed-docs/attachment', self::PDF_BYTES, 'bien-ban.pdf')->assertOk();
        $docSaved = $this->actingAs($owner)->postJson('/admin/_records/trashed-docs', [
            'title' => 'Biên bản',
            'attachment' => (string) $docStage->json('value'),
        ])->assertCreated();
        $docKey = (string) $docSaved->json('key');
        $docPath = (string) $this->actingAs($owner)
            ->getJson('/admin/_records/trashed-docs/'.$docKey)
            ->assertOk()
            ->json('data.attachment');

        $this->actingAs($owner)->deleteJson('/admin/_records/trashed-docs/'.$docKey)->assertNoContent();
        $disk->assertExists($docPath);

        $this->actingAs($owner)->postJson('/admin/_action/trashed-docs/force_delete', [
            'key' => $docKey,
        ])->assertOk();
        $disk->assertMissing($docPath);
    }

    public function test_staged_files_no_record_took_are_pruned(): void
    {
        [$owner] = $this->users();
        $disk = Storage::disk('local');

        $freshId = substr($this->stagedToken($owner, 'cover', self::pngOf(1, 1)), 7);
        $oldPath = 'tinoleaf-staging/'.str_repeat('B', 32);
        $disk->put($oldPath, self::pngOf(1, 1));
        $disk->put($oldPath.'.json', json_encode(['at' => time() - (7 * 3600)], JSON_THROW_ON_ERROR));

        $this->artisan('tinoleaf:prune-uploads', ['--hours' => 1])->assertFailed();
        $this->artisan('tinoleaf:prune-uploads')->assertSuccessful();

        $disk->assertMissing($oldPath);
        $disk->assertMissing($oldPath.'.json');
        $disk->assertExists('tinoleaf-staging/'.$freshId);
        $disk->assertExists('tinoleaf-staging/'.$freshId.'.json');
    }

    public function test_cross_panel_isolation_and_csrf_protection_on_uploads(): void
    {
        [$owner, , , $staff] = $this->users();

        // A file staged on `/admin` cannot be previewed or attached on `/warehouse`, even by the same user.
        $adminToken = $this->stagedToken($owner, 'cover', self::pngOf(2, 2));
        $adminId = substr($adminToken, 7);

        $this->actingAs($owner)->getJson('/warehouse/_uploads/'.$adminId)->assertNotFound();
        $crossPanelSave = $this->actingAs($owner)->postJson('/warehouse/_records/albums', [
            'title' => 'Kho khác',
            'cover' => $adminToken,
        ]);
        $crossPanelSave->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $crossPanelSave->getContent());

        // `staff` can view `trashed-docs` (`query($user)` includes the record) but lacks `update`:
        // `?record={id}` must return `403` before inspecting an oversize SVG file (`403` beats `413`/`415`).
        $doc = UhTrashedDocModel::query()->create(['title' => 'Nội quy']);
        $oversizeSvg = '<svg>'.str_repeat('x', 90 * 1024).'</svg>';
        $deniedUpdate = $this->stageFile(
            $staff,
            '/admin/_uploads/trashed-docs/attachment?record='.$doc->getKey(),
            $oversizeSvg,
            'x.svg',
        );
        $deniedUpdate->assertForbidden();
        JsonSchema::assert('Error', (string) $deniedUpdate->getContent());

        // Cross-site POST without CSRF token is blocked with 403 + X-CSRF-Error: token-mismatch.
        $this->app['env'] = 'local';
        $csrfRes = $this->actingAs($owner)
            ->withHeader('Sec-Fetch-Site', 'cross-site')
            ->post(
                '/admin/_uploads/albums/cover',
                ['file' => UploadedFile::fake()->createWithContent('a.png', self::pngOf(1, 1))],
                ['Accept' => 'application/json'],
            );
        $csrfRes->assertForbidden()->assertHeader('X-CSRF-Error', 'token-mismatch');
        JsonSchema::assert('Error', (string) $csrfRes->getContent());
    }

    private function stageFile(User $as, string $path, string $content, string $filename): TestResponse
    {
        return $this->actingAs($as)->post(
            $path,
            ['file' => UploadedFile::fake()->createWithContent($filename, $content)],
            ['Accept' => 'application/json'],
        );
    }

    private function stagedToken(User $as, string $field, string $content): string
    {
        $res = $this->stageFile($as, '/admin/_uploads/albums/'.$field, $content, 'a.png')->assertOk();

        return (string) $res->json('value');
    }

    private function responseBytes(TestResponse $response): string
    {
        $base = $response->baseResponse;
        if ($base instanceof StreamedResponse) {
            return $response->streamedContent();
        }

        return (string) $response->getContent();
    }

    private static function pngOf(int $width, int $height): string
    {
        return "\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"
            .pack('NN', $width, $height)
            ."\x08\x06\x00\x00\x00\x00\x00\x00\x00";
    }

    /**
     * @return array{0: User, 1: User, 2: User, 3: User}
     */
    private function users(): array
    {
        return [
            self::makeUser(1, 'owner@example.vn', 'owner', true),
            self::makeUser(2, 'other@example.vn', 'other', true),
            self::makeUser(3, 'viewer@example.vn', 'viewer', true),
            self::makeUser(4, 'staff@example.vn', 'staff', true),
        ];
    }

    private function registerPanel(Panel ...$panels): void
    {
        foreach ($panels as $panel) {
            $provider = new class($this->app, $panel) extends PanelProvider
            {
                public function __construct($app, private readonly Panel $given)
                {
                    parent::__construct($app);
                }

                public function panel(Panel $panel): Panel
                {
                    return $this->given;
                }
            };

            $this->app->register($provider, true);
        }
    }

    private static function makeUser(int $id, string $email, string $name, bool $isAdmin): User
    {
        $user = new User;
        $user->forceFill([
            'id' => $id,
            'name' => $name,
            'email' => $email,
            'is_admin' => $isAdmin,
        ]);

        return $user;
    }
}

final class UhAlbumModel extends Model
{
    protected $table = 'uh_albums';

    protected $guarded = [];

    protected $casts = [
        'scans' => 'array',
        'owner_id' => 'integer',
    ];
}

final class UhAlbumPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return ($user->name ?? '') !== 'viewer';
    }

    public function view(Authenticatable $user, Model $record): bool
    {
        return true;
    }

    public function create(Authenticatable $user): bool
    {
        return in_array(($user->name ?? ''), ['owner', 'other'], true);
    }

    public function update(Authenticatable $user, Model $record): bool
    {
        return (int) $record->getAttribute('owner_id') === (int) $user->getAuthIdentifier();
    }

    public function delete(Authenticatable $user, Model $record): bool
    {
        return true;
    }
}

final class UhAlbumResource extends Resource
{
    protected static string $model = UhAlbumModel::class;

    protected static ?string $slug = 'albums';

    protected static Icon $icon = Icon::Cube;

    protected static string $label = 'album';

    protected static string $pluralLabel = 'Album';

    protected static ?string $policy = UhAlbumPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return UhAlbumModel::query()->where('owner_id', '=', $user->getAuthIdentifier());
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('title')->label('Tên'))
            ->column(ImageColumn::make('cover')->label('Bìa'));
    }

    public static function form(Form $form): Form
    {
        return $form
            ->field(TextInput::make('title')->label('Tên')->required())
            ->field(FileUpload::make('cover')->label('Bìa')->image()->maxKb(64))
            ->field(
                FileUpload::make('scans')
                    ->label('Bản quét')
                    ->multiple()
                    ->maxFiles(2)
                    ->acceptedTypes('application/pdf', 'image/png')
                    ->directory('albums/scans'),
            );
    }

    public static function mutateFormDataBeforeCreate(array $data, Authenticatable $user): array
    {
        $data['owner_id'] = (int) $user->getAuthIdentifier();
        $data['scans'] ??= [];

        return $data;
    }
}

final class UhTrashedDocModel extends Model
{
    use SoftDeletes;

    public $timestamps = false;

    protected $table = 'uh_trashed_docs';

    protected $guarded = [];
}

final class UhTrashedDocPolicy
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
        return ($user->name ?? '') === 'owner';
    }

    public function update(Authenticatable $user, Model $record): bool
    {
        return ($user->name ?? '') === 'owner';
    }

    public function delete(Authenticatable $user, Model $record): bool
    {
        return ($user->name ?? '') === 'owner';
    }

    public function restore(Authenticatable $user, Model $record): bool
    {
        return ($user->name ?? '') === 'owner';
    }

    public function forceDelete(Authenticatable $user, Model $record): bool
    {
        return ($user->name ?? '') === 'owner';
    }
}

final class UhTrashedDocResource extends Resource
{
    protected static string $model = UhTrashedDocModel::class;

    protected static ?string $slug = 'trashed-docs';

    protected static Icon $icon = Icon::Doc;

    protected static string $label = 'biên bản';

    protected static string $pluralLabel = 'Biên bản';

    protected static ?string $policy = UhTrashedDocPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return UhTrashedDocModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('title')->label('Tên'))
            ->deleteAction()
            ->restoreAction()
            ->forceDeleteAction();
    }

    public static function form(Form $form): Form
    {
        return $form
            ->field(TextInput::make('title')->label('Tên')->required())
            ->field(FileUpload::make('attachment')->label('Tệp')->acceptedTypes('application/pdf'));
    }
}
