import { Copy, MessageSquare, X } from "lucide-react";
import { useI18n } from "../i18n";
import type { SmsNoticeData } from "../types";

export function SmsNotice({
  notice,
  onClose,
  onView,
  onCopy,
}: {
  notice: SmsNoticeData;
  onClose: () => void;
  onView: () => void;
  onCopy: () => void;
}) {
  const { t } = useI18n();

  return (
    <aside className="sms-notice" role="alert" aria-live="assertive">
      <div className="sms-notice-head">
        <span className="sms-notice-icon">
          <MessageSquare size={16} />
        </span>
        <div className="sms-notice-meta">
          <strong>{notice.sender}</strong>
          <span className="mono">{notice.time}</span>
        </div>
        <button
          className="icon-button tiny"
          onClick={onClose}
          aria-label={t("common.close")}
          title={t("common.close")}
        >
          <X size={13} />
        </button>
      </div>

      <p className="sms-notice-body">{notice.body}</p>

      {notice.code ? (
        <div className="sms-notice-code">
          <span>{t("sms.codeLabel")}</span>
          <strong className="mono">{notice.code}</strong>
          <button className="btn tiny ghost" onClick={onCopy}>
            <Copy size={12} />
            {t("common.copy")}
          </button>
        </div>
      ) : null}

      <div className="sms-notice-actions">
        <span className="sms-notice-count">
          {notice.count > 1
            ? t("sms.more", { count: notice.count - 1 })
            : notice.address}
        </span>
        <button className="btn tiny ghost" onClick={onView}>
          {t("sms.view")}
        </button>
      </div>
    </aside>
  );
}
