import { AdminGuard } from '@/components/admin/AdminGuard';
import { AdminShell } from '@/components/admin/AdminShell';
import { ToastProvider } from '@/components/admin/Toasts';
import { AdminDataProvider } from '@/lib/admin/data';

// Toutes les pages d'administration, à l'exception de la connexion et du nouveau mot de passe :
// session vérifiée, puis coquille commune (menu, compte, contenu). Les lignes sont lues une
// fois et partagées entre les écrans ; chaque écriture les remet à jour et le résultat en est
// annoncé par une notification.
export default function AdminDashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <AdminGuard>
      <ToastProvider>
        <AdminDataProvider>
          <AdminShell>{children}</AdminShell>
        </AdminDataProvider>
      </ToastProvider>
    </AdminGuard>
  );
}
