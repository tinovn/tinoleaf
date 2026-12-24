<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Support;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Tinoleaf\Support\Label;
use Tinoleaf\Support\UrlRule;

final class LabelUrlRuleTest extends TestCase
{
    public function test_default_labels_follow_the_column_name(): void
    {
        $this->assertSame('Category', Label::fromColumn('category_id'));
        $this->assertSame('Published at', Label::fromColumn('published_at'));
        $this->assertSame('Id', Label::fromColumn('id'));
        $this->assertSame('Đơn giá', Label::fromColumn('đơn_giá'));
        $this->assertSame('', Label::fromColumn(''));
    }

    public function test_relation_keys(): void
    {
        $this->assertSame('category.name', Label::relationKey('category_id', 'name'));
        $this->assertSame('owner.email', Label::relationKey('owner', 'email'));
    }

    /** @return iterable<string, array{string, bool}> */
    public static function urls(): iterable
    {
        yield 'path' => ['/admin/products/12', true];
        yield 'query' => ['/files/a.pdf?download=1#top', true];
        yield 'vietnamese' => ['/tìm/bánh', true];
        yield 'root' => ['/', true];
        yield 'empty' => ['', false];
        yield 'relative' => ['admin', false];
        yield 'protocol relative' => ['//evil.example', false];
        yield 'absolute' => ['https://evil.example', false];
        yield 'javascript' => ['javascript:alert(1)', false];
        yield 'backslash' => ['/\\evil.example', false];
        yield 'space' => ['/a b', false];
        yield 'tab' => ["/a\tb", false];
        yield 'newline' => ["/a\nb", false];
        yield 'nul' => ["/a\0b", false];
        yield 'del' => ["/a\x7fb", false];
        yield 'nbsp' => ["/a\u{00A0}b", false];
        yield 'line separator' => ["/a\u{2028}b", false];
        yield 'invalid utf-8' => ["/a\xffb", false];
        yield 'next line' => ["/a\u{0085}b", false];
        yield 'soft hyphen is not a separator' => ["/a\u{00AD}b", true];
        yield 'max length' => ['/'.str_repeat('a', 2047), true];
        yield 'too long' => ['/'.str_repeat('a', 2048), false];
    }

    #[DataProvider('urls')]
    public function test_same_origin_url_rule(string $url, bool $safe): void
    {
        $this->assertSame($safe, UrlRule::isSafeRelative($url));
    }

    public function test_external_url_rule(): void
    {
        $longest = 'https://example.com/'.str_repeat('a', 2028);
        foreach (['https://example.com', 'https://example.com:8443/a?b=1&c=@d#e', 'https://tiệm-bánh.vn/bài-viết', $longest] as $good) {
            $this->assertTrue(UrlRule::isSafeExternal($good), $good);
        }
        $refused = [
            '',
            '/admin',
            '//example.com',
            'example.com',
            'https://',
            'https:///a',
            'https://?a',
            'https://a..b/c',
            'https://.vn',
            'https://user@example.com',
            'https://user:pass@example.com',
            'https://example.com:port/',
            'https://example.com:99999/',
            'https://example.com:/',
            'https://exa%6dple.com',
            'https://example.com/a b',
            'https://example.com\\@evil.example',
            "https://example.com/a\nb",
            'javascript:alert(1)',
            'data:text/html,x',
            'ftp://example.com',
            $longest.'a',
        ];
        foreach ($refused as $url) {
            $this->assertFalse(UrlRule::isSafeExternal($url, http: true), $url);
        }
        $this->assertFalse(UrlRule::isSafeExternal('http://example.com/a'));
        $this->assertTrue(UrlRule::isSafeExternal('http://example.com/a', http: true));
    }
}
