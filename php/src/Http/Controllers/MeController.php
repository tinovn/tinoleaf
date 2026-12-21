<?php

declare(strict_types=1);

namespace Tinoleaf\Http\Controllers;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;
use Tinoleaf\Http\Middleware\PanelAccess;
use Tinoleaf\Panel;
use Tinoleaf\Schema\Error as SchemaError;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\Me;

/**
 * Answers `GET {path}/_me` (`$defs/Me`) for an authenticated panel user.
 */
final class MeController
{
    public function __invoke(Request $request): Response
    {
        $panel = $request->attributes->get(PanelAccess::ATTR_PANEL);
        $user = $request->attributes->get(PanelAccess::ATTR_USER);

        if (! $panel instanceof Panel || ! $user instanceof Authenticatable) {
            return new Response(
                Json::encode(new SchemaError(message: 'Unauthenticated.')),
                401,
                ['Content-Type' => 'application/json'],
            );
        }

        $id = (string) $user->getAuthIdentifier();
        $email = self::readAttribute($user, 'email');
        $name = self::readAttribute($user, 'name');
        if ($name === '') {
            $name = $email;
        }

        $me = new Me(
            id: $id,
            name: $name,
            email: $email,
            roles: $panel->resolveUserRoles($user),
        );

        return new Response(
            Json::encode($me),
            200,
            ['Content-Type' => 'application/json'],
        );
    }

    public static function readAttribute(Authenticatable $user, string $attribute): string
    {
        if ($user instanceof Model) {
            $val = $user->getAttribute($attribute);

            return is_string($val) ? $val : '';
        }

        $vars = get_object_vars($user);
        if (isset($vars[$attribute]) && is_string($vars[$attribute])) {
            return $vars[$attribute];
        }

        $magic = $user->{$attribute} ?? null;

        return is_string($magic) ? $magic : '';
    }
}
