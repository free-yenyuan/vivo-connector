import type {
  ActivityItem,
  Device,
  FileEntry,
  SmsThread,
  Transfer,
  VerificationCode,
} from "../types";

export const device: Device = {
  name: "iQOO 12 Pro",
  model: "V2329A",
  serial: "10HE7A2C9M00R",
  android: "15",
  originOS: "5.0",
  battery: 78,
  charging: true,
  storageTotal: 512,
  storageFree: 134,
  resolution: "1440 × 3200",
  refresh: 144,
  ip: "192.168.1.103",
  transport: "USB",
  adb: "37.0.4",
  usbVersion: "USB 2.0",
  connected: true,
};

export const phoneFiles: FileEntry[] = [
  { id: "f1", name: "DCIM", kind: "folder", meta: "1,284 项", modified: "今天 09:38" },
  { id: "f2", name: "Download", kind: "folder", meta: "32 项", modified: "今天 09:41" },
  { id: "f3", name: "Documents", kind: "folder", meta: "18 项", modified: "昨天 18:22" },
  { id: "f4", name: "Pictures", kind: "folder", meta: "624 项", modified: "昨天 21:10" },
  { id: "f5", name: "Music", kind: "folder", meta: "96 项", modified: "12月06日" },
  { id: "f6", name: "Android", kind: "folder", meta: "受限", modified: "12月01日" },
  { id: "f7", name: "IMG_20261209_093812.jpg", kind: "image", size: "4.2 MB", modified: "今天 09:38" },
  { id: "f8", name: "screen-2026-12-09.mp4", kind: "video", size: "128 MB", modified: "今天 08:54" },
  { id: "f9", name: "vivo-connector-0.1.0.apk", kind: "apk", size: "18.6 MB", modified: "昨天 22:04" },
  { id: "f10", name: "notes.pdf", kind: "document", size: "1.1 MB", modified: "昨天 16:30" },
];

export const localFiles: FileEntry[] = [
  { id: "l1", name: "Desktop", kind: "folder", meta: "12 项", modified: "今天 09:40" },
  { id: "l2", name: "Downloads", kind: "folder", meta: "48 项", modified: "今天 09:39" },
  { id: "l3", name: "Pictures", kind: "folder", meta: "210 项", modified: "昨天 20:18" },
  { id: "l4", name: "vivo-connector-0.1.0-setup.exe", kind: "file", size: "18.4 MB", modified: "今天 09:20" },
  { id: "l5", name: "IMG_20261209_093812.jpg", kind: "image", size: "4.2 MB", modified: "今天 09:38" },
  { id: "l6", name: "design-notes.md", kind: "document", size: "24 KB", modified: "昨天 23:12" },
];

export const transfers: Transfer[] = [
  {
    id: "t1",
    name: "IMG_20261209_093812.jpg",
    direction: "down",
    progress: 64,
    state: "active",
    size: "4.2 MB",
  },
  {
    id: "t2",
    name: "screen-2026-12-09.mp4",
    direction: "down",
    progress: 100,
    state: "done",
    size: "128 MB",
  },
];

export const threads: SmsThread[] = [
  {
    id: "th1",
    name: "中国联通",
    address: "10010",
    initials: "联",
    hue: 78,
    snippet: "您本月流量已使用 12.4GB，剩余 28.6GB。",
    time: "09:32",
    unread: 2,
    sim: "卡 1",
    messages: [
      {
        id: "m1",
        direction: "in",
        body: "【中国联通】您本月套餐内流量已使用 12.4GB，剩余 28.6GB。回复 TD 退订。",
        time: "09:32",
      },
      {
        id: "m2",
        direction: "in",
        body: "【中国联通】您的话费余额为 ¥86.40，本月账单将在 12 月 15 日生成。",
        time: "昨天 18:04",
      },
      {
        id: "m3",
        direction: "out",
        body: "好的，知道了。",
        time: "昨天 18:06",
      },
    ],
  },
  {
    id: "th2",
    name: "快递通知",
    address: "1069 8890 2210",
    initials: "递",
    hue: 34,
    snippet: "您的包裹已到菜鸟驿站，取件码 3-2-8。",
    time: "08:56",
    unread: 1,
    sim: "卡 2",
    messages: [
      {
        id: "m4",
        direction: "in",
        body: "【菜鸟驿站】您的包裹已到 3 号楼驿站，取件码 3-2-8，请于 20:00 前领取。",
        time: "08:56",
      },
    ],
  },
  {
    id: "th3",
    name: "招商银行",
    address: "95555",
    initials: "招",
    hue: 4,
    snippet: "验证码 482913，5 分钟内有效。",
    time: "昨天",
    unread: 0,
    sim: "卡 1",
    messages: [
      {
        id: "m5",
        direction: "in",
        body: "您正在进行账户登录验证，验证码 482913，5 分钟内有效。请勿向他人透露。",
        time: "昨天 21:16",
        code: "482913",
      },
      {
        id: "m6",
        direction: "in",
        body: "【招商银行】您尾号 8821 的账户于 12 月 8 日 21:14 完成一笔快捷支付，金额 ¥36.00。",
        time: "昨天 21:14",
      },
    ],
  },
  {
    id: "th4",
    name: "10086",
    address: "10086",
    initials: "移",
    hue: 196,
    snippet: "您已成功订购 10GB 流量包，立即生效。",
    time: "12月07日",
    unread: 0,
    sim: "卡 2",
    messages: [
      {
        id: "m7",
        direction: "in",
        body: "【中国移动】您已成功订购 10GB 国内通用流量包，立即生效，费用 20 元。",
        time: "12月07日 14:22",
      },
    ],
  },
];

export const verificationCode: VerificationCode = {
  code: "482913",
  sender: "招商银行",
  address: "95555",
  time: "刚刚",
  threadId: "th3",
};

export const activity: ActivityItem[] = [
  {
    id: "a1",
    kind: "message",
    title: "中国联通",
    detail: "本月流量已使用 12.4GB",
    time: "09:32",
  },
  {
    id: "a2",
    kind: "file",
    title: "screen-2026-12-09.mp4",
    detail: "已下载到 Downloads",
    time: "08:56",
  },
  {
    id: "a3",
    kind: "link",
    title: "设备已连接",
    detail: "USB · ADB 37.0.4",
    time: "08:51",
  },
];
