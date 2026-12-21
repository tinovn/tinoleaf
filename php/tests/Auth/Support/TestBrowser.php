<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Auth\Support;

use Illuminate\Support\Facades\Auth;
use Illuminate\Testing\TestResponse;

/**
 * Isolated stateful HTTP client with its own cookie jar, headers, and peer address/port for multi-browser
 * authentication, 2FA, session revocation, and proxy tests (matching Go `laraveltest.Client` / `NewBrowser()`).
 */
final class TestBrowser
{
    /** @var array<string, string> */
    private array $cookies = [];

    /** @var array<string, string> */
    private array $headers = [];

    public function __construct(
        private readonly AuthHttpTestCase $test,
        private ?string $remoteAddr = '127.0.0.1',
        private ?int $remotePort = 1234,
    ) {}

    public function withHeader(string $name, string $value): self
    {
        $clone = clone $this;
        $clone->headers[$name] = $value;

        return $clone;
    }

    public function withIp(string $ip, ?int $port = 1234): self
    {
        $clone = clone $this;
        $clone->remoteAddr = $ip;
        $clone->remotePort = $port;

        return $clone;
    }

    public function withoutSessionCookie(): self
    {
        $clone = clone $this;
        unset($clone->cookies[(string) config('session.cookie')]);

        return $clone;
    }

    public function hasCookie(string $name): bool
    {
        return isset($this->cookies[$name]);
    }

    public function hasRecallerCookie(string $guard = 'web'): bool
    {
        $recaller = Auth::guard($guard)->getRecallerName();

        return isset($this->cookies[$recaller]);
    }

    public function get(string $uri): TestResponse
    {
        return $this->send('GET', $uri, [], false);
    }

    public function getJson(string $uri): TestResponse
    {
        return $this->send('GET', $uri, [], true);
    }

    /** @param  array<string, mixed>  $data */
    public function postJson(string $uri, array $data = []): TestResponse
    {
        return $this->send('POST', $uri, $data, true);
    }

    /** @param  array<string, mixed>  $data */
    public function patchJson(string $uri, array $data = []): TestResponse
    {
        return $this->send('PATCH', $uri, $data, true);
    }

    /** @param  array<string, mixed>  $data */
    public function putJson(string $uri, array $data = []): TestResponse
    {
        return $this->send('PUT', $uri, $data, true);
    }

    /** @param  array<string, mixed>  $data */
    public function deleteJson(string $uri, array $data = []): TestResponse
    {
        return $this->send('DELETE', $uri, $data, true);
    }

    public function rawJson(string $method, string $uri, string $rawContent): TestResponse
    {
        return $this->send($method, $uri, [], true, $rawContent);
    }

    /** @param  array<string, mixed>  $data */
    private function send(string $method, string $uri, array $data, bool $json, ?string $rawContent = null): TestResponse
    {
        // Clear cached in-memory guard & session store attributes so every request authenticates strictly from cookies.
        Auth::forgetGuards();
        if (app()->bound('session')) {
            app('session')->driver()->flush();
        }

        $server = [];
        if ($this->remoteAddr !== null) {
            $server['REMOTE_ADDR'] = $this->remoteAddr;
        }
        if ($this->remotePort !== null) {
            $server['REMOTE_PORT'] = $this->remotePort;
        }

        $headers = $this->headers;
        if ($json) {
            $headers['Accept'] = 'application/json';
            $headers['Content-Type'] = 'application/json';
        }

        $response = $this->test->dispatchBrowserRequest(
            method: $method,
            uri: $uri,
            data: $data,
            cookies: $this->cookies,
            headers: $headers,
            server: $server,
            json: $json,
            rawContent: $rawContent,
        );

        foreach ($response->headers->getCookies() as $cookie) {
            $name = $cookie->getName();
            $expires = $cookie->getExpiresTime();
            if ($cookie->isCleared() || ($expires !== 0 && $expires < time()) || (string) $cookie->getValue() === '') {
                unset($this->cookies[$name]);
            } else {
                $this->cookies[$name] = (string) $cookie->getValue();
            }
        }

        return $response;
    }
}
