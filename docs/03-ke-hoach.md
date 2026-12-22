# 03 · Kế hoạch xây dựng — HOLO Construction

Nguyên tắc:
- **Dựng từ khuôn HOLO** (bỏ phần riêng của khuôn): đăng nhập, phân quyền, i18n, sáng / tối
  & màu, tour hướng dẫn, kiểm tra bản mới, sao lưu, launcher Windows, bộ cài, Docker, CI, ca quỹ, nhật ký; thêm phần
  riêng của đội thi công: vật tư & kho theo lô, đội & công nhân, công trình & dự toán, hiện trường, chấm công, thầu
  phụ, phát sinh, thu tiền theo mốc, giữ lại bảo hành, quyết toán.
- **Mỗi giai đoạn kết thúc bằng một bản dùng được.** Quy tắc nghiệp vụ theo mã trong `02-dac-ta.md`; test đặt tên
  theo mã (ví dụ `BR-C18 phát sinh: đề xuất có lý do…`).
- Giấy phép & miễn trừ bắt buộc theo khuôn: `MIEN-TRU-TRACH-NHIEM.md`, `DIEU-KHOAN-BO-SUNG.md`, `SECURITY.md`,
  ô đồng ý ở màn Thiết lập lần đầu.

## Tên

| | Giá trị |
|---|---|
| Tên hiển thị | HOLO Construction |
| Tên kỹ thuật (exe, thư mục dữ liệu, registry, mutex) | `ConstructionHoloAI` |
| Repo | GitHub `sondv18/holo_construction` (thư mục máy `D:/ai_code/holo_construction`) |
| Thư mục dữ liệu Windows | `%LOCALAPPDATA%\ConstructionHoloAI\data` (CSDL `cn.db`, sao lưu `cn-*.db`) |
| Tiền tố biến môi trường | `CN_` (`CN_DATA_DIR`, `CN_WEB_DIR`, `CN_PORT`, `CN_MODE`, `CN_ALLOW_LAN`, `CN_PUBLIC_HOSTS`, `CN_SECRET`, `CN_SETUP_TOKEN`) |
| Cookie phiên | `cnsid` |
| Khóa localStorage | `cn.` (`cn.lang`, `cn.mode`, `cn.accent`, `cn.menu`, `cn.nav`); tour `holo.onb.v1:construction:…` |
| Gói | `@construction/shared`, `@construction/web`, `@construction/server` |
| Cổng mặc định | 48400 |
| Ảnh Docker | `ghcr.io/sondv18/holo_construction` |

> Đã phát hành thì **không đổi tên kỹ thuật** (thư mục dữ liệu, exe, registry) — máy đã cài sẽ mất dữ liệu.

## Giai đoạn 0 — Dựng khung ✅
- Sao chép khuôn → đổi tên theo bảng trên; bỏ phần riêng của khuôn; đổi chữ ngành sang thi công xây dựng; favicon, icon đăng nhập, `launcher/assets/app.ico` hình mũ
  bảo hộ.
- Vai trò: Chủ thầu, Quản lý dự án, Chỉ huy trưởng / kỹ thuật, Thủ kho, Đội trưởng, Kế toán.

## Giai đoạn 1 — MVP đội thi công → bản 0.1 ✅

| STT | Màn hình | Ghi chú |
|---|---|---|
| 1 | Tổng quan | công trình đang thi công / trễ, phải thu, nợ thầu phụ và nhân công; tiến độ từng công trình so kế hoạch; mốc đủ điều kiện đề nghị thanh toán; vật tư dưới mức tối thiểu |
| 2 | Công trình | danh sách lọc trạng thái / trễ, tìm mã / tên / chủ đầu tư; tạo công trình |
| 3 | Chi tiết công trình | thanh thao tác (sửa có lý do, khởi công, bàn giao, quyết toán, hủy, in); tab Dự toán & tiến độ (giai đoạn, hạng mục, thanh Gantt, nghiệm thu), Hiện trường (khối lượng, nhật ký, ảnh), Vật tư (định mức / xuất / hao hụt, xuất / trả), Nhân công (chấm công, trả công), Chi phí (dự toán so thực tế, thầu phụ, chi phí khác), Thu tiền (mốc, đề nghị thanh toán, thu / hoàn, giữ lại), Phát sinh (đề xuất, duyệt / từ chối), Lịch sử |
| 4 | Chấm công | chấm nhanh cả đội theo công trình, ngày, hạng mục; tổng công và tiền công theo người |
| 5 | Vật tư & kho | vật tư, lô (nhập, hao hụt, kiểm kê), sổ kho |
| 6 | Đội & công nhân | đội, công nhân, đơn giá một công |
| 7 | Ca quỹ | mở / đóng ca, đếm tiền, chênh lệch |
| 8 | Báo cáo | theo kỳ và theo công trình: dự toán so thực tế, tiến độ, công nợ, dòng tiền, vật tư & hao hụt, lãi; xuất Excel |
| 9 | Nhật ký, Nhân viên, Cài đặt, Hướng dẫn | theo khuôn; nạp dữ liệu mẫu (2 công trình nhà ở) |

**Xong khi:** một vòng công trình chạy trọn: lập dự toán → mốc thanh toán → khởi công → chấm công, xuất vật tư,
ghi khối lượng, nhật ký, ảnh → phát sinh được duyệt → nghiệm thu giai đoạn → đề nghị thanh toán, thu tiền → thầu
phụ nghiệm thu, thanh toán → bàn giao → giải tỏa giữ lại → quyết toán → báo cáo lãi → đóng ca khớp tiền. Test đặt
tên theo mã BR‑C01..BR‑C32.

## Giai đoạn 2 → bản 0.2
1. Nhà cung cấp, phiếu mua vật tư giao thẳng công trình, công nợ nhà cung cấp.
2. Màn hiện trường gọn cho điện thoại của đội trưởng (khối lượng, nhật ký, ảnh, chấm công trong một màn).
3. Kho tại công trình (chuyển kho tổng ↔ công trình), kiểm kê cuối công trình.
4. Lương khoán theo khối lượng, tạm ứng cho đội / công nhân.
5. In biên bản nghiệm thu, đề nghị thanh toán theo mẫu nội bộ.

## Giai đoạn 3 → bản 1.0
- Máy thi công: lịch dùng, chi phí ca máy theo công trình.
- Mẫu dự toán dùng lại; nhập dự toán từ Excel.
- Kiểm thử tại một đội thi công thật ít nhất một công trình; phát hành `v1.0.0`: Setup.exe, portable.zip, Docker, `install.sh`.
