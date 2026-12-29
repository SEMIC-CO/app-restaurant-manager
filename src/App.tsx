import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { Toaster } from '@/components/ui';
import { ErrorBoundary, MobileSidebarDrawer, ProtectedRoute, PublicRoute } from '@/components/common';
import { useSessionBootstrap, useNavigationBootstrap, useRestaurantBootstrap } from '@/hooks';
import { PWABadge } from './components/pwa/pwa-badge';

const DashboardPage = lazy(() =>
  import('@/features/dashboard/dashboard-page').then((m) => ({
    default: m.DashboardPage,
  })),
);

const LoginPage = lazy(() =>
  import('@/features/auth/login-page').then((m) => ({ default: m.LoginPage })),
);
const RegisterPage = lazy(() =>
  import('@/features/auth/register-page').then((m) => ({
    default: m.RegisterPage,
  })),
);
const ForgotPasswordPage = lazy(() =>
  import('@/features/auth/forgot-password-page').then((m) => ({
    default: m.ForgotPasswordPage,
  })),
);
const ResetPasswordPage = lazy(() =>
  import('@/features/auth/reset-password-page').then((m) => ({
    default: m.ResetPasswordPage,
  })),
);
const ActivateAccountPage = lazy(() =>
  import('@/features/auth/activate-account-page').then((m) => ({
    default: m.ActivateAccountPage,
  })),
);

const POSPage = lazy(() =>
  import('@/features/checkout/pos-page').then((m) => ({ default: m.POSPage })),
);
const CheckoutPage = lazy(() =>
  import('@/features/checkout/checkout-page').then((m) => ({
    default: m.CheckoutPage,
  })),
);
const CashRegisterPage = lazy(() =>
  import('@/features/checkout/cash-register-page').then((m) => ({
    default: m.CashRegisterPage,
  })),
);
const KitchenPage = lazy(() =>
  import('@/features/kitchen/kitchen-page').then((m) => ({
    default: m.KitchenPage,
  })),
);
const DeliveryPage = lazy(() =>
  import('@/features/delivery/delivery-page').then((m) => ({
    default: m.DeliveryPage,
  })),
);
const AnalyticsPage = lazy(() =>
  import('@/features/analytics/analytics-page').then((m) => ({
    default: m.AnalyticsPage,
  })),
);
const ExpensesPage = lazy(() =>
  import('@/features/expenses/expenses-page').then((m) => ({
    default: m.ExpensesPage,
  })),
);
const BillingPage = lazy(() =>
  import('@/features/billing/billing-page').then((m) => ({
    default: m.BillingPage,
  })),
);
const InvoiceDetailPage = lazy(() =>
  import('@/features/billing/invoice-detail-page').then((m) => ({
    default: m.InvoiceDetailPage,
  })),
);
const ProfilePage = lazy(() =>
  import('@/features/profile/profile-page').then((m) => ({
    default: m.ProfilePage,
  })),
);
const ProductFormPage = lazy(() =>
  import('@/features/products/product-form-page').then((m) => ({
    default: m.ProductFormPage,
  })),
);
const InventoryPage = lazy(() =>
  import('@/features/inventory/inventory-page').then((m) => ({
    default: m.InventoryPage,
  })),
);
const CustomerDisplayPage = lazy(() =>
  import('@/features/customer-display/customer-display-page').then((m) => ({
    default: m.CustomerDisplayPage,
  })),
);
const OrdersPage = lazy(() =>
  import('@/features/orders/orders-page').then((m) => ({
    default: m.OrdersPage,
  })),
);
const OrderCreatePage = lazy(() =>
  import('@/features/orders/order-create-page').then((m) => ({
    default: m.OrderCreatePage,
  })),
);
const TablesPage = lazy(() =>
  import('@/features/orders/tables-page').then((m) => ({
    default: m.TablesPage,
  })),
);

const ProductsListPage = lazy(() =>
  import('@/features/settings/products-list-page').then((m) => ({
    default: m.ProductsListPage,
  })),
);
const CategoriesListPage = lazy(() =>
  import('@/features/settings/categories-list-page').then((m) => ({
    default: m.CategoriesListPage,
  })),
);
const TablesListPage = lazy(() =>
  import('@/features/settings/tables-list-page').then((m) => ({
    default: m.TablesListPage,
  })),
);
const EmployeesListPage = lazy(() =>
  import('@/features/settings/employees-list-page').then((m) => ({
    default: m.EmployeesListPage,
  })),
);
const EmployeePayrollPage = lazy(() =>
  import('@/features/settings/employee-payroll-page').then((m) => ({
    default: m.EmployeePayrollPage,
  })),
);
const NominaConfigPage = lazy(() =>
  import('@/features/settings/nomina-config-page').then((m) => ({
    default: m.NominaConfigPage,
  })),
);
const NominaPaymentsPage = lazy(() =>
  import('@/features/settings/nomina-payments-page').then((m) => ({
    default: m.NominaPaymentsPage,
  })),
);
const UsersListPage = lazy(() =>
  import('@/features/settings/users-list-page').then((m) => ({
    default: m.UsersListPage,
  })),
);
const UserCreatePage = lazy(() =>
  import('@/features/settings/user-create-page').then((m) => ({
    default: m.UserCreatePage,
  })),
);
const ProfilesListPage = lazy(() =>
  import('@/features/settings/profiles-list-page').then((m) => ({
    default: m.ProfilesListPage,
  })),
);
const MyRestaurantPage = lazy(() =>
  import('@/features/settings/my-restaurant-page').then((m) => ({
    default: m.MyRestaurantPage,
  })),
);
const CashRegistersListPage = lazy(() =>
  import('@/features/settings/cash-registers-list-page').then((m) => ({
    default: m.CashRegistersListPage,
  })),
);

const AlertDemoPage = lazy(() =>
  import('@/features/demo/alert-demo-page').then((m) => ({
    default: m.AlertDemoPage,
  })),
);
const NotFoundPage = lazy(() =>
  import('@/features/not-found/not-found-page').then((m) => ({
    default: m.NotFoundPage,
  })),
);

function RouteFallback() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center">
      <Loader2 className="h-8 w-8 animate-spin text-primary" />
    </div>
  );
}

function App() {
  useSessionBootstrap();
  useNavigationBootstrap();
  useRestaurantBootstrap();

  return (
    <ErrorBoundary>
      <BrowserRouter>
        <Suspense fallback={<RouteFallback />}>
        <Routes>
          {/* Rutas públicas */}
          <Route element={<PublicRoute />}>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/registro" element={<RegisterPage />} />
            <Route path="/recuperar-contrasena" element={<ForgotPasswordPage />} />
            <Route path="/restablecer-contrasena" element={<ResetPasswordPage />} />
            <Route path="/activar-cuenta" element={<ActivateAccountPage />} />
          </Route>

          {/* Rutas privadas (requieren sesión) */}
          <Route element={<ProtectedRoute />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/mesas" element={<TablesPage />} />
            <Route path="/pedidos" element={<OrdersPage />} />
            <Route path="/pedidos/nuevo" element={<OrderCreatePage />} />
            <Route
              path="/pedidos/:orderId/editar"
              element={<OrderCreatePage />}
            />
            <Route path="/checkout" element={<CheckoutPage />} />
            <Route path="/cocina" element={<KitchenPage />} />
            <Route path="/entregas" element={<DeliveryPage />} />
            <Route path="/caja" element={<POSPage />} />
            <Route path="/caja/cuadre" element={<CashRegisterPage />} />
            <Route path="/caja/vista-cliente" element={<CustomerDisplayPage />} />
            <Route path="/facturacion" element={<BillingPage />} />
            <Route path="/facturacion/:invoiceId" element={<InvoiceDetailPage />} />
            <Route path="/reportes" element={<AnalyticsPage />} />
            <Route path="/gastos" element={<ExpensesPage />} />
            <Route path="/inventario" element={<InventoryPage />} />
            <Route path="/perfil" element={<ProfilePage />} />
            <Route path="/productos/nuevo" element={<ProductFormPage />} />
            <Route
              path="/productos/:productId/editar"
              element={<ProductFormPage />}
            />

            {/* Configuración */}
            <Route
              path="/configuracion/productos"
              element={<ProductsListPage />}
            />
            <Route
              path="/configuracion/categorias"
              element={<CategoriesListPage />}
            />
            <Route path="/configuracion/mesas" element={<TablesListPage />} />
            <Route
              path="/configuracion/empleados"
              element={<EmployeesListPage />}
            />
            <Route
              path="/configuracion/empleados/:employeeId/nomina"
              element={<EmployeePayrollPage />}
            />
            <Route
              path="/configuracion/nomina"
              element={<NominaConfigPage />}
            />
            <Route
              path="/configuracion/nomina/pagos"
              element={<NominaPaymentsPage />}
            />
            <Route path="/configuracion/usuarios" element={<UsersListPage />} />
            <Route
              path="/configuracion/usuarios/nuevo"
              element={<UserCreatePage />}
            />
            <Route
              path="/configuracion/usuarios/editar/:userId"
              element={<UserCreatePage />}
            />
            <Route
              path="/configuracion/perfiles"
              element={<ProfilesListPage />}
            />
            <Route
              path="/configuracion/mi-restaurante"
              element={<MyRestaurantPage />}
            />
            <Route
              path="/configuracion/cajas"
              element={<CashRegistersListPage />}
            />

            {/* Demo (solo en desarrollo) */}
            {import.meta.env.DEV && (
              <Route path="/demo/alerts" element={<AlertDemoPage />} />
            )}

            {/* 404 autenticado */}
            <Route path="*" element={<NotFoundPage />} />
          </Route>

          {/* 404 público */}
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
      <MobileSidebarDrawer />
      <Toaster />
      <PWABadge />
      </BrowserRouter>
    </ErrorBoundary>
  );
}

export default App;
