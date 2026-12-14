# Cổng trước khi công khai repo

Repo đang private. Năm bước dưới đây **bắt buộc** trước khi đổi sang public (chốt 10/12/2026). Chưa làm trong bản
0.1.0. Bản đầy đủ, có tên máy và lệnh cụ thể, nằm trong hồ sơ bàn giao nội bộ của plan (không đưa vào repo, để
lịch sử git không chứa tên nội bộ).

1. **Gỡ runner tự host `lt-tinoleaf`** theo mục "Remove" của tài liệu runner nội bộ. Repo public mà còn runner tự
   host thì pull request của bất kỳ ai cũng chạy mã trên máy nội bộ.
2. **Chuyển CI sang cách an toàn được chọn lúc đó** (runner do GitHub cấp hoặc tương đương); xoá nhãn
   `self-hosted` khỏi mọi workflow; không runner tự host nào nhận pull request từ fork.
3. **Bật "Require approval for all outside collaborators"** cho workflow; không dùng `pull_request_target`.
4. **Quét bí mật cả lịch sử** (gitleaks) và quét lịch sử tìm tên máy, địa chỉ IP, tên người dùng, đường dẫn và
   cổng nội bộ theo danh sách trong hồ sơ bàn giao; có thì làm sạch lịch sử trước.
5. **Chủ dự án đồng ý** rồi mới đổi sang public.

Đăng crates.io là việc riêng, sau cổng này. Workspace đang đặt `publish = false` để không đăng nhầm.
