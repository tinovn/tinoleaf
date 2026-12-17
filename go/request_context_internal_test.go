package tinoleaf

import "testing"

func TestPortOf(t *testing.T) {
	for _, c := range []struct {
		name, peer, client string
		forwardedFor       []string
		want               uint16
	}{
		{"a direct client has the connection port", "203.0.113.7:54321", "203.0.113.7", nil, 54321},
		{"an IPv4 client seen by a server on ::", "[::ffff:203.0.113.7]:54321", "203.0.113.7", nil, 54321},
		{"forwarded headers do not change a direct client", "203.0.113.7:54321", "203.0.113.7", []string{"198.51.100.9:1111"}, 54321},
		{"the port comes with the client entry", "10.0.0.1:40000", "203.0.113.7", []string{"203.0.113.7:54321"}, 54321},
		{"the nearest entry naming the client", "10.0.0.1:40000", "203.0.113.7", []string{"198.51.100.9:1111, 203.0.113.7:54321, 10.0.0.2:5000"}, 54321},
		{"an IPv6 client entry", "10.0.0.1:40000", "2001:db8::1", []string{"[2001:db8::1]:443"}, 443},
		{"an IPv4 client written as IPv6", "10.0.0.1:40000", "203.0.113.7", []string{"::ffff:203.0.113.7"}, 0},
		{"several header lines", "10.0.0.1:40000", "203.0.113.7", []string{"198.51.100.9", "203.0.113.7:2000"}, 2000},
		{"no port written: never the proxy's", "10.0.0.1:40000", "203.0.113.7", []string{"203.0.113.7"}, 0},
		{"a bracketed address without a port", "10.0.0.1:40000", "203.0.113.7", []string{"[2001:db8::1]", "203.0.113.7"}, 0},
		{"junk is skipped", "10.0.0.1:40000", "203.0.113.7", []string{"junk, 203.0.113.7"}, 0},
		{"a bracketed IPv4 address with a port, as the framework reads it", "10.0.0.1:40000", "203.0.113.7", []string{"[203.0.113.7]:80"}, 80},
		{"a port that is not a number is no port", "10.0.0.1:40000", "203.0.113.7", []string{"198.51.100.9:7, 203.0.113.7:abc"}, 0},
		{"no X-Forwarded-For", "10.0.0.1:40000", "203.0.113.7", nil, 0},
		{"port 0 is no port", "127.0.0.1:0", "127.0.0.1", nil, 0},
		{"an unknown peer", "@", "127.0.0.1", nil, 0},
	} {
		if got := portOf(c.peer, c.client, c.forwardedFor); got != c.want {
			t.Errorf("%s: portOf(%q, %q, %q) = %d, want %d", c.name, c.peer, c.client, c.forwardedFor, got, c.want)
		}
	}
}
