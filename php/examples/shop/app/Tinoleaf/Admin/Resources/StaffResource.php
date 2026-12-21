<?php

declare(strict_types=1);

namespace App\Tinoleaf\Admin\Resources;

use App\Models\User;
use App\Policies\StaffPolicy;
use App\Providers\AdminPanelProvider;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Tinoleaf\Actions\Action;
use Tinoleaf\Actions\ActionContext;
use Tinoleaf\Actions\ActionOutcome;
use Tinoleaf\Forms\Components\Textarea;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Tables\Columns\BadgeColumn;
use Tinoleaf\Tables\Columns\DateColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\SortDirection;
use Tinoleaf\Tables\Table;

final class StaffResource extends Resource
{
    protected static string $model = User::class;

    protected static ?string $policy = StaffPolicy::class;

    protected static ?string $slug = 'staff';

    protected static Icon $icon = Icon::Users;

    protected static string $label = 'nhân viên';

    protected static string $pluralLabel = 'Nhân viên';

    /**
     * @var list<array{value: string, label: string, color: Color}>
     */
    private const array ROLES = [
        ['value' => 'owner', 'label' => 'Chủ cửa hàng', 'color' => Color::Success],
        ['value' => 'manager', 'label' => 'Quản lý', 'color' => Color::Info],
        ['value' => 'kitchen', 'label' => 'Bếp & Kho', 'color' => Color::Warning],
    ];

    public static function roleLabel(?string $role): string
    {
        if ($role === null || $role === '') {
            return '';
        }

        foreach (self::ROLES as $entry) {
            if ($entry['value'] === $role) {
                return $entry['label'];
            }
        }

        return '';
    }

    public static function query(Authenticatable $user): Builder
    {
        return User::query()->where(static function (Builder $query): void {
            $query->where('is_admin', true)->orWhere('is_warehouse', true);
        });
    }

    public static function table(Table $table): Table
    {
        $roleColumn = BadgeColumn::make('role')->label('Vai trò');
        foreach (self::ROLES as $role) {
            $roleColumn->option($role['value'], $role['label'], $role['color']);
        }

        return $table
            ->column(TextColumn::make('name')->label('Họ tên')->searchable()->sortable())
            ->column(TextColumn::make('email')->label('Email')->searchable())
            ->column($roleColumn)
            ->column(DateColumn::make('locked_at')->label('Khoá lúc')->sortable())
            ->column(TextColumn::make('lock_reason')->label('Lý do khoá')->limit(40))
            ->defaultSort('name', SortDirection::Asc)
            ->action(self::lockAction())
            ->action(self::unlockAction());
    }

    // docs:start staff-lock-action

    public static function lockAction(): Action
    {
        return Action::make('lock', 'Khoá tài khoản')
            ->icon(Icon::Lock)
            ->color(Color::Danger)
            ->confirm(
                'Khoá tài khoản',
                'Nhân viên bị đăng xuất khỏi mọi thiết bị và không đăng nhập được cho tới khi mở khoá.',
            )
            ->confirmLabel('Khoá tài khoản')
            ->field(
                Textarea::make('reason')
                    ->label('Lý do khoá')
                    ->required()
                    ->maxLength(500)
                    ->rows(3),
            )
            ->rules([
                'reason' => ['required', 'string', 'min:5', 'max:500'],
            ])
            ->canRun(static fn (Authenticatable $user, User $staff): bool => ! AdminPanelProvider::isPublicDemo()
                && $user instanceof User
                && app(StaffPolicy::class)->lock($user, $staff))
            ->handle(static function (ActionContext $ctx, User $staff, array $data = []): ActionOutcome {
                $reason = is_string($data['reason'] ?? null) ? trim($data['reason']) : '';
                $staff->forceFill([
                    'locked_at' => now(),
                    'lock_reason' => $reason,
                    'remember_token' => null,
                ])->save();

                // Every session of that account ends now, also if it is unlocked later.
                if (config('session.driver') === 'database') {
                    $connection = config('session.connection');
                    $rawTable = config('session.table');
                    $table = is_string($rawTable) && $rawTable !== '' ? $rawTable : 'sessions';
                    $db = is_string($connection) && $connection !== ''
                        ? DB::connection($connection)
                        : DB::connection();
                    $db->table($table)->where('user_id', $staff->id)->delete();
                }

                return ActionOutcome::warning("Đã khoá tài khoản {$staff->name}");
            });
    }

    // docs:end

    public static function unlockAction(): Action
    {
        return Action::make('unlock', 'Mở khoá')
            ->icon(Icon::Key)
            ->color(Color::Success)
            ->confirm(
                'Mở khoá tài khoản?',
                'Nhân viên đăng nhập lại được bằng mật khẩu của mình.',
            )
            ->canRun(static fn (Authenticatable $user, User $staff): bool => ! AdminPanelProvider::isPublicDemo()
                && $user instanceof User
                && app(StaffPolicy::class)->unlock($user, $staff))
            ->handle(static function (ActionContext $ctx, User $staff): ActionOutcome {
                $staff->forceFill([
                    'locked_at' => null,
                    'lock_reason' => null,
                ])->save();

                return ActionOutcome::success("Đã mở khoá tài khoản {$staff->name}");
            });
    }
}
