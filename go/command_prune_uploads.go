package tinoleaf

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"io/fs"
	"slices"
	"strings"
	"time"

	"go.laravel.com/console"
	"go.laravel.com/storage"
)

// pruneUploads is tinoleaf:prune-uploads [--hours=6] [--disk=local] [--lang=vi|en]: it removes the files
// of NewFileUpload fields that were staged and never saved on a record. Schedule it daily, once for each
// disk the fields use.
type pruneUploads struct {
	hours      int
	disk, lang string
}

func (*pruneUploads) Name() string        { return "tinoleaf:prune-uploads" }
func (*pruneUploads) Description() string { return "Remove staged uploads that no record took" }

func (c *pruneUploads) Flags(flags *flag.FlagSet) {
	flags.IntVar(&c.hours, "hours", 6, "hours after which a staged file goes; at least 2, the time a form may still use it")
	flags.StringVar(&c.disk, "disk", "local", "the `disk` of the file fields")
	flags.StringVar(&c.lang, "lang", "vi", "language of messages: vi or en")
}

func (c *pruneUploads) Run(ctx context.Context, out *console.Console) error {
	vi := c.lang != "en"
	pick := func(v, e string) string {
		if vi {
			return v
		}
		return e
	}
	if c.hours < 2 {
		return errors.New(pick("--hours phải từ 2 trở lên: một tệp tạm còn dùng được trong 2 giờ.",
			"--hours must be 2 or more: a staged file can still be used for 2 hours."))
	}
	disk := storage.From(ctx).Disk(c.disk)
	cutoff := time.Now().Add(-time.Duration(c.hours) * time.Hour).Unix()
	var ids []string
	for path, err := range disk.Files(ctx, stagingFolder) {
		if errors.Is(err, fs.ErrNotExist) {
			break
		}
		if err != nil {
			return err
		}
		if id := strings.TrimSuffix(path, ".json"); !slices.Contains(ids, id) {
			ids = append(ids, id)
		}
	}
	removed := 0
	for _, id := range ids {
		if stagedAt(ctx, disk, id) >= cutoff {
			continue
		}
		for _, path := range []string{id, id + ".json"} {
			if err := disk.Delete(ctx, path); err != nil && !errors.Is(err, fs.ErrNotExist) {
				return err
			}
		}
		removed++
	}
	out.Info(pick(fmt.Sprintf("Đã xoá %d tệp tạm cũ hơn %d giờ trên đĩa %s.", removed, c.hours, c.disk),
		fmt.Sprintf("Removed %d staged files older than %d hours from the %s disk.", removed, c.hours, c.disk)))
	return nil
}

// stagedAt is when a file was staged: its note's time, else the time the file or its note was last written.
func stagedAt(ctx context.Context, disk *storage.Disk, id string) int64 {
	if note, err := disk.JSON[stagedNote](ctx, id+".json"); err == nil && note.At > 0 {
		return note.At
	}
	for _, path := range []string{id, id + ".json"} {
		if at, err := disk.LastModified(ctx, path); err == nil {
			return at.Unix()
		}
	}
	return 0
}
