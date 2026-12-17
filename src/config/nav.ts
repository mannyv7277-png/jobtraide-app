export type SidebarCountKey = "tasks_open" | "crews_active" | "clients" | "enquiries_unread" | "quotes_in_review" | "invoices_overdue" | "invoices_unpaid";

export interface NavItem {
  /** Plain label, or a terminology key rendered with the workspace's term. */
  label: string;
  terminologyLabel?: "field_team";
  href: string;
  icon: string;
  badge?: SidebarCountKey;
  supervisorStatus?: boolean;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const NAV: NavGroup[] = [
  {
    label: "Workspace",
    items: [
      { label: "Overview", href: "/overview", icon: "layout-dashboard" },
      { label: "Reports", href: "/reports", icon: "chart-column" },
      { label: "Tasks", href: "/tasks", icon: "list-checks", badge: "tasks_open" },
    ],
  },
  {
    label: "People",
    items: [
      { label: "Field team", terminologyLabel: "field_team", href: "/field-team", icon: "hard-hat", badge: "crews_active" },
      { label: "Clients", href: "/clients", icon: "users", badge: "clients" },
      { label: "Enquiries", href: "/enquiries", icon: "inbox", badge: "enquiries_unread" },
      { label: "Announcements", href: "/announcements", icon: "megaphone" },
    ],
  },
  {
    label: "Business",
    items: [
      { label: "Quote review", href: "/quote-review", icon: "file-check", badge: "quotes_in_review" },
      { label: "Finance", href: "/finance", icon: "wallet", badge: "invoices_overdue" },
      { label: "Invoices", href: "/invoices", icon: "file-text", badge: "invoices_unpaid" },
    ],
  },
  {
    label: "AI Ops",
    items: [
      { label: "Supervisor", href: "/supervisor", icon: "sparkles", supervisorStatus: true },
      { label: "Workflows", href: "/workflows", icon: "workflow" },
      { label: "Automations", href: "/automations", icon: "bot" },
    ],
  },
  {
    label: "System",
    items: [
      { label: "Activity log", href: "/activity-log", icon: "activity" },
      { label: "Integrations", href: "/integrations", icon: "plug" },
      { label: "Settings", href: "/settings", icon: "settings" },
    ],
  },
];
