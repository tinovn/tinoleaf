<?php

declare(strict_types=1);

namespace Tinoleaf\Http\Controllers;

use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Tinoleaf\Support\Assets;

/** Serves a file of the renderer bundle; a request carrying the current hash may be cached for a year. */
final class AssetController
{
    public function __invoke(Request $request, string $file): BinaryFileResponse
    {
        $path = Assets::path($file);
        if ($path === null) {
            throw new NotFoundHttpException;
        }
        $response = new BinaryFileResponse($path, 200, [
            'Content-Type' => Assets::contentType($file),
            'X-Content-Type-Options' => 'nosniff',
        ], true, null, false, false);
        if ($request->query('id') === Assets::hash($file)) {
            $response->headers->set('Cache-Control', 'public, max-age=31536000, immutable');
        } else {
            $response->headers->set('Cache-Control', 'no-cache');
        }

        return $response;
    }
}
