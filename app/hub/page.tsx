import Link from 'next/link';
import {
  ShoppingBag,
  ShieldCheck,
  Bike,
  CheckCircle2,
  Database,
  Wallet,
  FileBarChart,
  ExternalLink,
  ArrowRight,
} from 'lucide-react';

const portals = [
  {
    title: 'Customer Storefront',
    path: '/',
    description: 'Browse inventory, add to cart, upload prescriptions, and test Paystack prepaid checkout.',
    badge: 'PUBLIC',
    badgeClass: 'bg-emerald-100 text-emerald-800',
    icon: ShoppingBag,
  },
  {
    title: 'Pharmacist Admin & POS',
    path: '/admin',
    description: 'Manage paid orders, tamper-seal to SEALED_READY, and run Samaru counter POS.',
    badge: 'ADMIN / POS',
    badgeClass: 'bg-slate-900 text-white',
    icon: ShieldCheck,
  },
  {
    title: 'Zaria Dispatch Rider Portal',
    path: '/rider',
    description: 'View ZARIA_RAPID sealed jobs, verify customer OTP delivery, and check 70% rider payout.',
    badge: 'RIDER',
    badgeClass: 'bg-amber-100 text-amber-900',
    icon: Bike,
  },
  {
    title: 'Checkout Verify Page',
    path: '/checkout/verify',
    description: 'Landing page where Paystack redirects back to confirm payment reference and order status.',
    badge: 'PAYSTACK',
    badgeClass: 'bg-blue-100 text-blue-800',
    icon: CheckCircle2,
  },
];

const apiChecks = [
  {
    label: 'Rider Wallet API',
    path: '/api/rider/wallet?riderId=b37b8185-b901-48ec-bfd4-8f987dd3a7a2',
    icon: Wallet,
  },
  {
    label: 'Riders Due Report API',
    path: '/api/reports/riders-due',
    icon: FileBarChart,
  },
  {
    label: 'Orders API',
    path: '/api/orders',
    icon: Database,
  },
];

export default function PortalHubPage() {
  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <div className="max-w-5xl mx-auto px-4 py-10 space-y-8">
        <header className="bg-emerald-950 text-white rounded-2xl p-6 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-300">
              Rukayyah Pharmacy • Local Testing Hub
            </p>
            <h1 className="text-2xl font-extrabold mt-1">All Portals Control Center</h1>
            <p className="text-sm text-emerald-100 mt-1">
              8/9 Sokoto Road, Beside Union Bank, Samaru, Zaria
            </p>
          </div>
          <span className="inline-flex items-center px-3 py-1.5 rounded-full text-xs font-bold bg-emerald-800 text-emerald-100 w-fit">
            100% Prepaid Flow
          </span>
        </header>

        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {portals.map((portal) => {
            const Icon = portal.icon;
            return (
              <Link
                key={portal.path}
                href={portal.path}
                className="group bg-white border border-slate-200 hover:border-emerald-600 rounded-2xl p-5 shadow-sm transition flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-800">
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${portal.badgeClass}`}>
                      {portal.badge}
                    </span>
                  </div>
                  <div>
                    <h2 className="text-lg font-extrabold text-slate-900 group-hover:text-emerald-800 transition">
                      {portal.title}
                    </h2>
                    <p className="text-sm text-slate-600 mt-1">{portal.description}</p>
                  </div>
                </div>
                <div className="flex items-center justify-between text-xs font-bold text-emerald-800 pt-2 border-t border-slate-100">
                  <span className="font-mono text-slate-500">{portal.path}</span>
                  <span className="inline-flex items-center gap-1 group-hover:translate-x-0.5 transition">
                    Open Portal <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </Link>
            );
          })}
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
          <h2 className="text-sm font-extrabold uppercase tracking-wide text-slate-700">
            Quick API &amp; Data Checks (Open in New Tab)
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {apiChecks.map((item) => {
              const Icon = item.icon;
              return (
                <a
                  key={item.path}
                  href={item.path}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between gap-2 px-4 py-3 rounded-xl bg-slate-50 hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 text-xs font-bold text-slate-800 transition"
                >
                  <span className="inline-flex items-center gap-2 truncate">
                    <Icon className="w-4 h-4 text-emerald-700 shrink-0" />
                    {item.label}
                  </span>
                  <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </a>
              );
            })}
          </div>
        </section>
      </div>
    </main>
  );
}
