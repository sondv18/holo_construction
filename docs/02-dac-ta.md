# 02 · Đặc tả nghiệp vụ và kỹ thuật — HOLO Construction

Tiền lưu **số nguyên đồng**. Khối lượng, vật tư và công lưu **phần nghìn** (số nguyên: 12,5 m3 = 12 500; 1 công =
1000). Tỷ lệ giữ lại lưu **phần vạn** (5% = 500). Ngày kế hoạch, ngày chấm công, ngày khối lượng là chuỗi
`yyyy-mm-dd` theo **ngày làm việc** của đơn vị (Cài đặt → Múi giờ; trống = giờ máy). Thời điểm lưu **mili-giây
UTC**, hiển thị theo giờ máy.

Nguyên tắc chung: máy chủ luôn tự tính lại tiền, khối lượng và kiểm quyền; mọi số tổng hợp (tiến độ, chi phí thực
tế, hao hụt, công nợ, lãi) **tính lại từ dữ liệu gốc**, không lưu số cộng dồn; mọi thao tác ghi có `client_key`
để bấm hai lần / mất mạng gửi lại **không tạo trùng**; sửa sau khởi công, hủy, hoàn tiền, xuất vượt định mức, từ
chối phát sinh, nghiệm thu thiếu khối lượng, giải tỏa giữ lại sớm, quyết toán còn nợ **bắt buộc lý do** và ghi
nhật ký (ai, lúc nào, vì sao) cùng lịch sử công trình.

Phần mềm **chỉ ghi nhận** số liệu người dùng nhập; không thay cho quy chuẩn xây dựng, an toàn lao động hay hồ sơ
pháp lý công trình.

---

# A. Nghiệp vụ

## A1. Vật tư & kho theo lô (`cn_items`, `cn_lots`, `cn_moves`)
- Vật tư: mã không trùng (không phân biệt hoa thường), tên, đơn vị, **đơn giá dự toán**, tồn tối thiểu, ngừng dùng.
- **Tồn chỉ nằm ở lô.** Lô có mã `LOyyMMddNNNN`, nhà cung cấp, số hóa đơn / phiếu, đơn giá thực tế. Không lô nào âm.
- Phát sinh kho: nhập mua, **xuất cho công trình** (gắn công trình + hạng mục), **trả từ công trình**, hao hụt
  trong kho, kiểm kê. Mỗi dòng ghi lô, số lượng có dấu, đơn giá, chứng từ, người ghi, lý do.
- Xuất theo lô nhập trước (FIFO); giá vật tư thực tế của công trình = giá các lô đã xuất.

## A2. Đội & công nhân (`cn_crews`, `cn_workers`)
- Đội: mã, tên, đội trưởng, điện thoại. Công nhân: mã, tên, đội, tay nghề, **đơn giá một công**, đang làm / đã nghỉ.

## A3. Công trình & dự toán (`cn_projects`, `cn_phases`, `cn_tasks`, `cn_task_materials`, `cn_milestones`)
- Công trình: mã `CTyyMMddNNNN`, tên, địa chỉ, chủ đầu tư (tên, điện thoại), số hợp đồng, ngày bắt đầu / kết thúc kế
  hoạch, **tỷ lệ giữ lại** bảo hành, **thời hạn bảo hành** (tháng), ghi chú.
- Vòng đời: `draft` lập dự toán → `active` đang thi công → `completed` đã bàn giao (đang bảo hành) → `settled` đã
  quyết toán (khóa); hoặc `cancelled` đã hủy.
- Giai đoạn (móng, thân, hoàn thiện…) → hạng mục: mã không trùng trong công trình, tên, đơn vị, **khối lượng**,
  **đơn giá hợp đồng**, định mức vật tư / 1 đơn vị, nhân công / thầu phụ / chi phí khác dự toán / 1 đơn vị, ngày
  bắt đầu / kết thúc kế hoạch, đội phụ trách.
- Giá trị hợp đồng = Σ khối lượng × đơn giá. Chi phí dự toán = Σ khối lượng × (vật tư theo đơn giá dự toán +
  nhân công + thầu phụ + khác).
- **Khởi công chốt dự toán gốc** (khối lượng gốc, giá trị gốc). Sau khởi công, khối lượng / đơn giá chỉ đổi qua
  phát sinh được duyệt; kế hoạch ngày đổi được nhưng cần lý do.
- Mốc thanh toán: tên, số tiền, giai đoạn gắn kèm (nếu có), hạn. Trạng thái: chờ → **đủ điều kiện** (giai đoạn
  gắn kèm đã nghiệm thu, hoặc không gắn giai đoạn) → **đã đề nghị** → **đã thu đủ**.

## A4. Hiện trường (`cn_progress`, `cn_diaries`, `cn_photos`)
- Khối lượng thực hiện theo ngày của từng hạng mục; tổng không vượt khối lượng dự toán hiện hành (phần vượt phải lập
  phát sinh).
- Nhật ký công trường: ngày, thời tiết, số người, nội dung, vướng mắc. Ảnh hiện trường: JPEG / PNG / WebP ≤ 3 MB,
  máy chủ kiểm chữ ký tệp, tên tệp do máy chủ sinh.
- Tiến độ hạng mục = khối lượng đã làm / khối lượng; kế hoạch theo ngày = tỷ lệ số ngày đã qua trong khoảng kế hoạch;
  hạng mục **trễ** khi quá ngày kết thúc kế hoạch mà chưa xong; công trình trễ khi có hạng mục trễ hoặc quá ngày kết thúc.
- Nghiệm thu giai đoạn: đạt / không đạt, thành phần tham gia, ghi chú. Đạt thì khóa khối lượng của giai đoạn.

## A5. Vật tư, nhân công, thầu phụ, chi phí (`cn_attendance`, `cn_wage_payments`, `cn_subcontracts`, `cn_sub_accepts`, `cn_sub_payments`, `cn_expenses`)
- Định mức vật tư công trình = Σ định mức × khối lượng dự toán. **Hao hụt** = xuất ròng − định mức × khối lượng đã
  thực hiện.
- Chấm công theo ngày × hạng mục × công nhân (0,5 / 1 / 1,5 công); tiền công = công × đơn giá của người đó tại thời
  điểm chấm. Trả công ghi theo người, không vượt số còn nợ.
- Hợp đồng thầu phụ: mã `TPyyMMddNNNN`, nhà thầu phụ, phạm vi, giá trị, tỷ lệ giữ lại, hạng mục (nếu có); nghiệm thu
  khối lượng (tiền), thanh toán.
- Chi phí khác: máy thi công, vận chuyển, lán trại / chi phí chung công trường, khác; có thể hủy kèm lý do.
- Mọi khoản chi tiền (trả công, thầu phụ, chi phí) ghi hình thức tiền mặt / chuyển khoản; tiền mặt tính vào ca quỹ.

## A6. Phát sinh (`cn_changes`)
- Đề xuất: tiêu đề, lý do, các dòng (tăng / giảm khối lượng hạng mục có sẵn, hoặc hạng mục mới). Máy chủ tính chênh
  lệch giá trị và chi phí. Trạng thái `pending` → `approved` / `rejected`.
- Duyệt: cập nhật khối lượng, thêm hạng mục (`origin = change`), giá trị hợp đồng = gốc + phát sinh đã duyệt.

## A7. Thu tiền, bàn giao, quyết toán (`cn_receipts`, `cn_project_events`)
- Đề nghị thanh toán mốc: số đề nghị = số tiền mốc − giữ lại (theo tỷ lệ của công trình). Phải thu = Σ đã đề nghị −
  đã thu ròng.
- Thu / hoàn tiền theo hình thức; tiền mặt vào ca quỹ.
- Bàn giao: mọi giai đoạn đã nghiệm thu, không còn phát sinh chờ (hoặc có lý do); bắt đầu tính hạn bảo hành.
- Giải tỏa giữ lại: sau bàn giao; trước hạn bảo hành cần lý do; giải tỏa cả phần giữ lại của thầu phụ.
- Quyết toán: chốt giá trị, chi phí, lãi; còn công nợ cần lý do; sau quyết toán chỉ xem.

## A8. Báo cáo
- Theo kỳ: giá trị thực hiện, chi phí thực tế, lãi; theo công trình: dự toán so thực tế (vật tư, nhân công, thầu
  phụ, khác), tiến độ, trễ; công nợ chủ đầu tư, thầu phụ, nhân công; dòng tiền theo ngày (thu, chi); vật tư đã xuất
  và hao hụt. Xuất Excel.

## A9. Mã quy tắc (BR)

| Mã | Quy tắc | Nội dung |
|---|---|---|
| BR-C01 | Vật tư | Mã không trùng; tồn = tổng các lô theo giá lô |
| BR-C02 | Phân quyền | Kiểm ở máy chủ theo vai trò; người không có quyền xem chi phí không thấy giá vốn, lãi |
| BR-C03 | Không âm | Không lô nào âm |
| BR-C04 | Xuất theo lô | Lô nhập trước xuất trước; giá vật tư thực tế theo giá lô |
| BR-C05 | Hao hụt trong kho | Hao hụt / kiểm kê bắt buộc lý do |
| BR-C06 | Dự toán | Chỉ sửa khi đang lập; mã hạng mục không trùng; giai đoạn còn hạng mục không xóa |
| BR-C07 | Khởi công | Cần ít nhất một hạng mục; chốt dự toán gốc |
| BR-C08 | Mốc thanh toán | Tổng mốc không vượt giá trị hợp đồng; mốc đã đề nghị không sửa / xóa |
| BR-C09 | Tiến độ | % kế hoạch theo ngày; quá hạn chưa xong là trễ; đổi kế hoạch sau khởi công cần lý do |
| BR-C10 | Chấm công | Không ngày tương lai; công nhân đang làm; tối đa 1,5 công / người / ngày |
| BR-C11 | Chấm trùng | Không trùng người × ngày × hạng mục; xóa cần lý do, phần đã trả công không xóa |
| BR-C12 | Xuất vượt định mức | Bắt buộc lý do |
| BR-C13 | Trả vật tư | Về đúng lô đã xuất, không quá số đã xuất |
| BR-C14 | Hao hụt công trình | Xuất ròng − định mức × khối lượng đã thực hiện |
| BR-C15 | Khối lượng | Không vượt dự toán hiện hành, không ngày tương lai, chỉ khi đang thi công |
| BR-C16 | Nhật ký, ảnh | Chỉ khi thi công / bảo hành; ảnh kiểm định dạng thật, ≤ 3 MB |
| BR-C17 | Nghiệm thu | Đủ khối lượng mới đạt (thiếu cần quyền + lý do); không đạt cần lý do; đạt thì khóa khối lượng |
| BR-C18 | Phát sinh | Đề xuất có lý do; chỉ người có quyền duyệt; duyệt mới cập nhật dự toán, giữ dự toán gốc |
| BR-C19 | Hạng mục phát sinh | Mã không trùng; không vào giai đoạn đã nghiệm thu; còn phát sinh chờ thì chưa bàn giao |
| BR-C20 | Nghiệm thu thầu phụ | Không vượt giá trị hợp đồng thầu phụ |
| BR-C21 | Trả thầu phụ | Không vượt phần đã nghiệm thu trừ giữ lại |
| BR-C22 | Chi phí khác | Bắt buộc nội dung; hủy cần lý do, không tính vào chi phí |
| BR-C23 | Trả công | Không vượt số còn nợ của người đó tại công trình |
| BR-C24 | Đề nghị thanh toán | Mốc đủ điều kiện; giữ lại theo tỷ lệ; một lần |
| BR-C25 | Thu / hoàn | Thu không vượt còn phải thu; hoàn cần quyền, lý do, không vượt đã thu |
| BR-C26 | Giữ lại bảo hành | Giải tỏa sau bàn giao; trước hạn cần lý do; giải tỏa cả thầu phụ |
| BR-C27 | Bàn giao, hủy | Bàn giao cần mọi giai đoạn đã nghiệm thu; hủy cần lý do, chưa thu tiền, vật tư đã trả về kho |
| BR-C28 | Quyết toán | Sau bàn giao; còn công nợ cần lý do; chốt số liệu, khóa chi phí |
| BR-C29 | Ca quỹ | Tiền mặt dự kiến = đầu ca + thu − hoàn − chi tiền mặt; ghi chênh lệch |
| BR-C30 | Chống trùng | Cùng `client_key` không tạo trùng công trình, khối lượng, xuất vật tư, chấm công, khoản thu, chi |
| BR-C31 | Nhật ký thao tác | Ghi người, thời điểm, lý do; nhân viên không xem được |
| BR-C32 | Báo cáo | Dự toán so thực tế, tiến độ, công nợ, dòng tiền, lãi công trình; xuất Excel |

Mỗi mã có kiểm thử mang tên mã trong `tests/construction.test.ts`.

---

# B. Kiểm soát chung

| Yêu cầu | Cách làm |
|---|---|
| Phân quyền theo vai trò | Chủ thầu (toàn quyền), Quản lý dự án (trừ cài đặt, tài khoản), Chỉ huy trưởng / kỹ thuật, Thủ kho, Đội trưởng, Kế toán — bảng quyền ở `packages/shared/src/roles.ts`; máy chủ kiểm mọi lệnh |
| Ai / lúc nào / vì sao | Các thao tác ở nguyên tắc chung ghi `audit_log`; màn *Nhật ký thao tác* lọc theo loại, xuất Excel; mỗi công trình có tab Lịch sử (`cn_project_events`) |
| Chống bấm trùng | `client_key` trên mọi thao tác ghi |
| Tìm kiếm, lọc | Công trình theo trạng thái / trễ / mã, tên, chủ đầu tư; vật tư, lô, sổ kho; công nhân theo đội; chấm công theo công trình / kỳ |
| Xuất Excel | Báo cáo công trình, nhật ký thao tác |
| Sao lưu | Tự sao lưu hằng ngày + sao lưu thủ công, giữ N bản (`cn-<thời điểm>-<lý do>.db`) |
| Đối soát cuối ca | Tiền mặt dự kiến gồm thu / hoàn của chủ đầu tư và chi tiền mặt (trả công, thầu phụ, chi phí); số khoản trong ca |

# C. Kỹ thuật
Realtime qua SSE (`catalog`, `stock`, `project`, `money`, `shift`). Ghi dữ liệu trong transaction (lồng nhau bằng
savepoint). Fastify 5 + `node:sqlite`; React 19 + Vite + Tailwind 4; `@construction/shared`. Migration chỉ thêm mới
— phần xây dựng ở `0002_construction`: `cn_items`, `cn_lots`, `cn_moves`, `cn_crews`, `cn_workers`, `cn_projects`,
`cn_phases`, `cn_tasks`, `cn_task_materials`, `cn_milestones`, `cn_progress`, `cn_diaries`, `cn_photos`,
`cn_attendance`, `cn_wage_payments`, `cn_subcontracts`, `cn_sub_accepts`, `cn_sub_payments`, `cn_expenses`,
`cn_changes`, `cn_receipts`, `cn_project_events` (+ các bảng khuôn: `users`, `sessions`, `audit_log`,
`idempotency`, `shifts`, `settings`…).
