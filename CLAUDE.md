# HOLO Construction — ghi chú cho Claude

- Phần mềm cho đội thi công xây dựng. **Bản 0.1 = MVP Giai đoạn 1** (`docs/release-notes/v0.1.0.md`); đặc tả ở
  `docs/` (`02-dac-ta.md`: mã BR-C01..BR-C32, mỗi mã có test cùng tên trong `tests/construction.test.ts`).
- Lõi ở `apps/server/src/app/construction/`: `stock.ts` (vật tư, lô, FIFO, không lô nào âm), `crews.ts` (đội, công
  nhân), `projects.ts` (công trình, giai đoạn, hạng mục, mốc, vòng đời draft → active → completed → settled /
  cancelled), `changes.ts` (phát sinh: đề xuất / duyệt / từ chối), `site.ts` (khối lượng, nhật ký, ảnh, nghiệm thu),
  `money.ts` (xuất / trả vật tư, chấm công, trả công, thầu phụ, chi phí, đề nghị thanh toán, thu / hoàn, giải tỏa
  giữ lại), `calc.ts` (mọi số tổng hợp tính lại từ dữ liệu gốc: tiến độ, trễ, chi phí, hao hụt, công nợ, dòng tiền),
  `reports.ts`. Route `http/construction-routes.ts`; migration `0002_construction` (bảng `cn_*`). DTO ở
  `packages/shared/src/construction.ts`.
- Tên kỹ thuật `ConstructionHoloAI`; tiền tố biến `CN_`; cookie `cnsid`; localStorage `cn.`; cổng 48400; repo
  `sondv18/holo_construction`. Monorepo pnpm: `apps/server` (Fastify 5 + node:sqlite), `apps/web` (React 19 + Vite +
  Tailwind 4), `packages/shared` (`@construction/shared`).
- Node 26 portable trên máy dev: `export PATH="/d/ai_code/pos_local/.tools/node:$PATH"`; vitest chạy từ gốc
  (`TZ=UTC pnpm exec vitest run tests/construction.test.ts`).
- Trước khi commit: `pnpm typecheck && pnpm lint && TZ=UTC pnpm test && pnpm build`.
- Tiền lưu số nguyên đồng; khối lượng, vật tư, công lưu phần nghìn (số nguyên: 1 công = 1000); tỷ lệ giữ lại lưu
  phần vạn (5% = 500); ngày kế hoạch là chuỗi `yyyy-mm-dd` theo múi giờ đơn vị; thời điểm là mili-giây UTC. Mọi
  thao tác ghi có `clientKey`; sửa sau khởi công / hủy / hoàn tiền / xuất vượt định mức / từ chối phát sinh / nghiệm
  thu thiếu khối lượng / quyết toán còn nợ bắt buộc lý do + `ctx.audit` + sự kiện công trình. Realtime SSE (`catalog`,
  `stock`, `project`, `money`, `shift`). Migration chỉ thêm mới.
- i18n: `t('câu Việt')`, tiếng Anh ở `packages/shared/src/i18n/en.ts`; `node scripts/i18n.mjs missing` phải ra 0.
  Tour: `apps/web/src/onboarding/tours/index.ts` + `i18n.en.ts` (mọi màn chính có tour).
- Giấy phép & miễn trừ bắt buộc (MIEN-TRU-TRACH-NHIEM / DIEU-KHOAN-BO-SUNG / SECURITY + ô đồng ý Thiết lập lần
  đầu). Không nhúng khóa/mật khẩu mặc định vào mã. Không font-weight 800. Không đưa dữ liệu công trình thật vào repo.
