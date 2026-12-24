import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Banknote, Calculator, LockOpen, MonitorPlay } from "lucide-react";
import { POSLayout } from "@/app/layout";
import { ConfigSidebar, AppHeader, SideDrawer } from "@/components/common";
import { Button } from "@/components/ui";
import {
  CartFab,
  CashierFilters,
  CashierFooter,
  CashRegisterTitle,
  ChargeDialog,
  ChargeReceiptTicket,
  OrderCard,
  OrderTicket,
  TablesGrid,
  type CashierView,
  type ChargeReceiptData,
} from "@/components/pos";
import {
  toast,
  useCurrentHeadquarter,
  useFloorTables,
  useMediaQuery,
  useOrderEvents,
} from "@/hooks";
import {
  cashRegisterService,
  invoiceService,
  orderService,
  productService,
  publishCustomerDisplay,
  subscribeCustomerDisplay,
  type CustomerDisplayPhase,
  type CustomerDisplaySnapshot,
} from "@/services";
import {
  useAuthStore,
  useCartStore,
  useCashRegisterUiStore,
  useNavigationStore,
  useRestaurantStore,
} from "@/store";
import { formatOrderNumber, mapApiOrder, toISODate } from "@/utils";
import type {
  ApiCashRegister,
  ApiInvoice,
  CashRegisterCurrentState,
  FloorTable,
  Order,
} from "@/types";

/**
 * Estados que la Caja lista para cobrar: los activos (pendiente, en
 * preparación y listo) y los **entregados** todavía sin pagar. El pedido
 * entregado es justamente el que falta cobrar: la matriz del backend lo
 * lleva de `delivered` a `paid` al facturarlo.
 */
const CHARGEABLE_ORDER_STATUSES = [
  "pending",
  "preparing",
  "ready",
  "delivered",
] as const;

function apiErrorMessage(resp: { code: number; msg: string; data: unknown }, fallback: string) {
  const data: unknown = resp.data;
  if (Array.isArray(data)) return data.join(", ");
  return resp.msg || fallback;
}

/** Snapshot que se envía a la segunda pantalla con los datos reales del ticket. */
function buildDisplaySnapshot(
  cart: ReturnType<typeof useCartStore.getState>,
  order: Order | null,
  phase: CustomerDisplayPhase,
): CustomerDisplaySnapshot {
  const items = cart.items.map((item) => ({
    name: item.productName,
    quantity: item.quantity,
    subtotal: Number(item.subtotal),
  }));
  return {
    phase,
    orderNumber: order?.orderNumber ?? cart.loadedOrder?.orderNumber ?? null,
    table: cart.table?.name ?? order?.tableNumber ?? null,
    customerName: cart.customerName || order?.customerName || null,
    items,
    subtotal: cart.getSubtotal(),
    discount: cart.getDiscount(),
    tip: cart.getTip(),
    total: cart.getPayable(),
    paymentMethod: items.length > 0 ? cart.paymentMethod : null,
  };
}

/**
 * Caja (/caja): dos filtros en el área principal — **Pedidos** (los que
 * faltan por cobrar: pendientes, en preparación, listos y entregados) y
 * **Mesas** (las ocupadas). Al hacer clic en una mesa o en un pedido, sus
 * datos (ítems, cliente y mesa) se cargan en el ticket de la caja con su
 * total real.
 */
export function POSPage() {
  /** Arranca siempre en el filtro "Pedidos". */
  const [view, setView] = useState<CashierView>("pedidos");
  const navigate = useNavigate();
  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedTable, setSelectedTable] = useState<FloorTable | null>(null);
  /** Formulario de cobro (Cobrar → datos del cliente, efectivo y factura). */
  const [chargeOpen, setChargeOpen] = useState(false);
  /** Vista previa imprimible abierta directo desde el ícono de imprimir del ticket. */
  const [receiptData, setReceiptData] = useState<ChargeReceiptData | null>(null);
  const headquarter = useCurrentHeadquarter();
  const restaurant = useRestaurantStore((state) => state.restaurant);
  /** En pantallas < lg el ticket se abre como drawer desde el FAB. */
  const isDesktop = useMediaQuery("(min-width: 1024px)");
  const [ticketOpen, setTicketOpen] = useState(false);
  /** Estado que se refleja en la vista cliente (segunda pantalla). */
  const [displayPhase, setDisplayPhase] = useState<CustomerDisplayPhase>("idle");
  const [paidSnapshot, setPaidSnapshot] = useState<CustomerDisplaySnapshot | null>(null);

  /** Cajas de la sede + estado de la seleccionada (selector del header). */
  const [cashMine, setCashMine] = useState<ApiCashRegister[]>([]);
  const [cashState, setCashState] = useState<CashRegisterCurrentState | null>(
    null,
  );
  /** Facturas cobradas en la sesión abierta (desglose por método de pago). */
  const [sessionInvoices, setSessionInvoices] = useState<ApiInvoice[]>([]);
  /** Solo el ADMINISTRADOR ve el selector de caja en el header. */
  const isAdmin = useNavigationStore((state) => state.isAdmin);
  /** Selección compartida con el Cuadre de caja. */
  const selectedRegisterId = useCashRegisterUiStore(
    (state) => state.selectedRegisterId,
  );
  const setSelectedRegisterId = useCashRegisterUiStore(
    (state) => state.setSelectedRegisterId,
  );

  /**
   * Estado de la caja seleccionada: alimenta el selector del header y
   * decide si el botón dice "Cuadre de caja" (abierta) o "Abrir caja"
   * (cerrada). Se recarga al cambiar la selección.
   */
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [mineResp, stateResp] = await Promise.all([
          cashRegisterService.listMine(),
          cashRegisterService.getCurrent(selectedRegisterId ?? undefined),
        ]);
        if (!active) return;
        if (mineResp.code === 200) setCashMine(mineResp.data);
        if (stateResp.code === 200) {
          setCashState(stateResp.data);
          // Facturas de la sesión abierta: desde la apertura hasta hoy,
          // filtradas por esta caja. Sirven para el desglose Efectivo/Tarjeta/QR.
          if (stateResp.data.activeSession) {
            const openedAt = new Date(stateResp.data.activeSession.openedAt);
            const dateFrom = openedAt.toISOString().slice(0, 10);
            const dateTo = toISODate();
            const invResp = await invoiceService.list({
              dateFrom,
              dateTo,
              limit: 100,
            });
            if (invResp.code === 200) {
              const registerId = stateResp.data.register.id;
              setSessionInvoices(
                invResp.data.items.filter(
                  (invoice) =>
                    (invoice.cashRegisterId ?? 0) === registerId &&
                    invoice.status !== 'cancelled',
                ),
              );
            }
          } else {
            setSessionInvoices([]);
          }
        } else if (stateResp.code === 404 && selectedRegisterId !== null) {
          // Selección obsoleta (caja eliminada): se limpia y reconsulta.
          setSelectedRegisterId(null);
        }
      } catch {
        // Sin red se conserva el último estado (el cobro también valida).
      }
    })();
    return () => {
      active = false;
    };
  }, [selectedRegisterId, setSelectedRegisterId]);

  // Si la ventana crece a escritorio vuelve el panel fijo: se cierra el
  // drawer para no dejarlo abierto por detrás del panel.
  useEffect(() => {
    if (isDesktop && ticketOpen) setTicketOpen(false);
  }, [isDesktop, ticketOpen]);

  // Sin polling: la Caja se refresca con el socket (abajo), que recarga
  // tanto los pedidos como la ocupación de las mesas.
  const { tables, loading: tablesLoading, refresh } = useFloorTables({
    poll: false,
  });
  const headquarterId = useAuthStore((state) => state.user?.headquarterId ?? null);
  const loadOrder = useCartStore((state) => state.loadOrder);
  const clearCart = useCartStore((state) => state.clearCart);
  const loadedOrder = useCartStore((state) => state.loadedOrder);
  /** Ítems del ticket: lo que muestra el badge del FAB del carrito. */
  const cartItems = useCartStore((state) => state.items);
  // Cambios del ticket que deben reflejarse en la vista cliente.
  const paymentMethod = useCartStore((state) => state.paymentMethod);
  const tipRate = useCartStore((state) => state.tipRate);
  /** Propina en modo "Otro" (importe fijo): también refresca la vista cliente. */
  const customTip = useCartStore((state) => state.customTip);
  const useCustomTip = useCartStore((state) => state.useCustomTip);

  const load = useCallback(async () => {
    try {
      const [ordersResps, products] = await Promise.all([
        Promise.all(
          CHARGEABLE_ORDER_STATUSES.map((status) =>
            orderService.list({ limit: 100, status }),
          ),
        ),
        productService.listAll(),
      ]);

      const failed = ordersResps.find((resp) => resp.code !== 200);
      if (failed) {
        toast({
          variant: "warning",
          title: "❌ Error al cargar pedidos",
          description: apiErrorMessage(failed, "No se pudieron cargar los pedidos."),
        });
        return;
      }

      const nameByProduct = new Map(
        products.map((product) => [product.id, product.name]),
      );
      setOrders(
        ordersResps
          .flatMap((resp) => resp.data.items)
          .map((order) => mapApiOrder(order, nameByProduct))
          .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()),
      );
    } catch {
      toast({
        variant: "warning",
        title: "❌ Error al cargar pedidos",
        description: "No se pudo conectar con el servidor.",
      });
    } finally {
      setOrdersLoading(false);
    }
  }, []);

  // Carga inicial; el refresco posterior lo dispara el socket de abajo.
  useEffect(() => {
    void load();
  }, [load]);

  /**
   * El socket avisa de cada alta, cambio o borrado de pedido: con eso basta
   * para que los pedidos, los productos del ticket y la ocupación de las
   * mesas queden al día. La Caja ya no hace polling.
   */
  const handleOrderEvent = useCallback(() => {
    void load();
    void refresh();
  }, [load, refresh]);

  // Tiempo real (Socket.IO): el ticket y las mesas se actualizan al instante.
  useOrderEvents({
    onOrderCreated: handleOrderEvent,
    onOrderUpdated: handleOrderEvent,
    onOrderDeleted: handleOrderEvent,
  });

  const occupiedTables = useMemo(
    () => tables.filter((table) => table.floorStatus === "occupied"),
    [tables],
  );

  const selectedOrder = useMemo(
    () => orders.find((order) => order.id === selectedId) ?? null,
    [orders, selectedId],
  );

  /** Carga (o reemplaza) el ticket de la caja con los datos del pedido. */
  const handleLoadOrder = (order: Order, table: FloorTable | null) => {
    loadOrder({
      order: {
        id: order.id,
        orderNumber: order.orderNumber,
        discount: Math.max(0, order.subtotal - order.total),
      },
      items: order.items,
      customerName: order.customerName ?? "",
      table,
    });
    setSelectedId(order.id);
    setSelectedTable(table);
    setDisplayPhase("charging");
    setPaidSnapshot(null);

    // Móvil/tablet: el panel del ticket está detrás del FAB, así que al
    // cargar un pedido (o una mesa) se abre de una vez el drawer con lo
    // que se va a cobrar. En escritorio el panel fijo ya está a la vista.
    if (!isDesktop) setTicketOpen(true);
  };

  /** Clic en un pedido de la lista: busca su mesa (si es de tipo mesa). */
  const handleSelectOrder = (order: Order) => {
    const table =
      order.type === "mesa"
        ? tables.find((item) => item.orderNumber === order.orderNumber) ??
          tables.find((item) => item.name === (order.tableNumber ?? ""))
        : undefined;
    handleLoadOrder(order, table ?? null);
  };

  /** Clic en una mesa ocupada: carga el pedido activo que la tiene asignada. */
  const handleSelectTable = (table: FloorTable) => {
    const order =
      orders.find((item) => item.orderNumber === table.orderNumber) ??
      orders.find(
        (item) => item.type === "mesa" && item.tableNumber === table.name,
      );

    if (!order) {
      toast({
        variant: "warning",
        title: "❌ Mesa sin pedido",
        description: `No se encontró un pedido activo para ${table.name}.`,
      });
      return;
    }
    handleLoadOrder(order, table);
  };

  const handleClearTicket = () => {
    clearCart();
    setSelectedId(null);
    setSelectedTable(null);
    setDisplayPhase("idle");
    setPaidSnapshot(null);
  };

  /**
   * Facturación completada: se limpia el ticket y se refrescan las mesas
   * al instante para ver la mesa liberada (además del socket).
   */
  const handleFacturado = () => {
    // Se publica el estado "pagado" ANTES de vaciar el carrito para que la
    // vista cliente conserve el detalle y el total de lo recién cobrado.
    setPaidSnapshot(
      buildDisplaySnapshot(useCartStore.getState(), selectedOrder, "paid"),
    );
    setDisplayPhase("paid");
    clearCart();
    setSelectedId(null);
    setSelectedTable(null);
    setTicketOpen(false);
    // Recarga pedidos + facturas de hoy para que el footer refresque el
    // cobrado al instante (el socket solo avisa de cambios en pedidos).
    void load();
    void refresh();
  };

  /** Publica el ticket en la vista cliente y responde cuando se abre. */
  const publishDisplay = useCallback(() => {
    const snapshot =
      displayPhase === "paid" && paidSnapshot
        ? paidSnapshot
        : buildDisplaySnapshot(
            useCartStore.getState(),
            selectedOrder,
            displayPhase,
          );
    publishCustomerDisplay(headquarterId, snapshot);
  }, [displayPhase, headquarterId, paidSnapshot, selectedOrder]);

  useEffect(() => {
    publishDisplay();
  }, [
    publishDisplay,
    cartItems,
    paymentMethod,
    tipRate,
    customTip,
    useCustomTip,
    loadedOrder,
  ]);

  useEffect(
    () =>
      subscribeCustomerDisplay(headquarterId, (message) => {
        if (message.type === "ready") publishDisplay();
      }),
    [headquarterId, publishDisplay],
  );

  /**
   * La caja seleccionada está CERRADA → el botón Cobrar del ticket queda
   * inhabilitado (no se factura sin sesión abierta en la caja en uso).
   * `null` = aún sin estado: se deja habilitado y `handleCharge` revalida.
   */
  const registerClosed = cashState !== null && !cashState.activeSession;

  /**
   * Abrir el cobro: ANTES se comprueba que la caja SELECCIONADA tenga
   * sesión abierta (la API también lo rechaza con 409, aquí se avisa sin
   * abrir el diálogo).
   */
  const handleCharge = async () => {
    try {
      const resp = await cashRegisterService.getCurrent(
        selectedRegisterId ?? undefined,
      );
      if (resp.code === 200 && !resp.data.activeSession) {
        toast({
          variant: "warning",
          title: "🔒 Caja cerrada",
          description:
            "Esta caja está cerrada: ábrela en Caja → Cuadre de caja antes de cobrar.",
        });
        return;
      }
    } catch {
      // Sin red el backend sigue validando: se intenta abrir el diálogo.
    }
    setChargeOpen(true);
  };
  const filters = useMemo(
    () => [
      { id: "pedidos" as const, label: "Pedidos", count: orders.length },
      { id: "mesas" as const, label: "Mesas", count: occupiedTables.length },
    ],
    [orders.length, occupiedTables.length],
  );

  const main =
    view === "mesas" ? (
      tablesLoading && tables.length === 0 ? (
        <TablesGrid tables={[]} loading />
      ) : occupiedTables.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed bg-card py-16 text-center">
          <span className="text-4xl">🪑</span>
          <p className="mt-4 font-medium">No hay mesas ocupadas</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Todas las mesas están libres en este momento.
          </p>
        </div>
      ) : (
        <TablesGrid
          tables={occupiedTables}
          onSelectTable={handleSelectTable}
          selectedId={selectedTable?.id ?? null}
          allowOccupied
        />
      )
    ) : ordersLoading && orders.length === 0 ? (
      <div className="flex flex-col items-center justify-center rounded-lg border border-dashed bg-card py-16 text-center">
        <span className="text-4xl">⏳</span>
        <p className="mt-4 font-medium">Cargando pedidos…</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Consultando los pedidos de la sede
        </p>
      </div>
    ) : orders.length === 0 ? (
      <div className="flex flex-col items-center justify-center rounded-lg border border-dashed bg-card py-16 text-center">
        <span className="text-4xl">🧾</span>
        <p className="mt-4 font-medium">No hay pedidos por cobrar</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Aparecerán aquí los pedidos pendientes, en preparación, listos o
          entregados.
        </p>
      </div>
    ) : (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {orders.map((order) => (
          <OrderCard
            key={order.id}
            order={order}
            selected={order.id === selectedId}
            onSelect={() => handleSelectOrder(order)}
          />
        ))}
      </div>
    );

  // El MISMO ticket se usa en el panel fijo de escritorio y en el drawer
  // móvil: todo su estado vive en `useCartStore`, así que duplicarlo en el
  // DOM no genera conflictos.
  const handlePrintTicket = useCallback(async () => {
    const cart = useCartStore.getState();
    if (cart.items.length === 0) return;

    const round2 = (value: number) =>
      Math.round((value + Number.EPSILON) * 100) / 100;
    const isLoaded = selectedOrder !== null && cart.loadedOrder !== null;
    const subtotal = round2(cart.getSubtotal());
    const discount = isLoaded ? round2(cart.getDiscount()) : 0;
    const tax = isLoaded ? 0 : round2(cart.getTax());

    let previouslyPaid = 0;
    if (isLoaded && selectedOrder) {
      try {
        const resp = await invoiceService.listByOrder(Number(selectedOrder.id));
        if (resp.code === 200 && Array.isArray(resp.data)) {
          previouslyPaid = round2(
            resp.data
              .filter((invoice) => invoice.status !== "cancelled")
              .reduce((sum, invoice) => sum + Number(invoice.total), 0),
          );
        }
      } catch {
        // Sin facturas cargadas se muestra el total completo del pedido.
      }
    }

    const orderTotal = isLoaded
      ? round2(subtotal - discount)
      : round2(subtotal + tax);
    const invoiceTotal =
      previouslyPaid > 0
        ? round2(Math.max(0, orderTotal - previouslyPaid))
        : orderTotal;
    const tip = cart.useCustomTip || !isLoaded
      ? round2(cart.getTip())
      : round2(invoiceTotal * cart.tipRate);
    const total = round2(invoiceTotal + tip);
    const receivedRaw = cart.amountReceived.trim();
    const receivedValue = receivedRaw !== "" ? Number.parseFloat(receivedRaw) || 0 : null;
    const tipLabel = cart.useCustomTip
      ? "Propina voluntaria"
      : cart.tipRate > 0
        ? `Propina voluntaria (${Math.round(cart.tipRate * 100)}%)`
        : "Propina voluntaria";

    setReceiptData({
      restaurantName: headquarter?.name ?? null,
      address: headquarter?.address ?? null,
      phone: restaurant?.phone ?? restaurant?.whatsapp ?? null,
      tipNotice: restaurant?.tipNotice ?? null,
      orderNumber: selectedOrder
        ? formatOrderNumber(selectedOrder.orderNumber)
        : undefined,
      tableName: selectedTable?.name ?? cart.table?.name ?? null,
      customerName:
        cart.customerName.trim() || selectedOrder?.customerName?.trim() || null,
      customerIdentification: null,
      splitLabel: null,
      itemsHeading: "Productos a pagar",
      items: cart.items.map((item) => ({
        name: item.productName,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        subtotal: round2(item.subtotal),
      })),
      subtotal,
      discount,
      discountLabel: "Descuento",
      tax,
      chargeAmount: null,
      invoiceTotal,
      tip,
      tipLabel,
      total,
      paymentMethod: null,
      amountReceived: receivedValue,
      change: receivedValue !== null ? round2(receivedValue - total) : null,
      previouslyPaid,
      pendingAfter: 0,
      printedAt: new Date().toISOString(),
    });
  }, [selectedOrder, selectedTable, headquarter, restaurant]);

  const ticketNode = (
    <OrderTicket
      orderNumber={
        selectedOrder ? formatOrderNumber(selectedOrder.orderNumber) : "Ticket nuevo"
      }
      table={selectedTable}
      onPrint={loadedOrder || cartItems.length > 0 ? () => void handlePrintTicket() : undefined}
      onClearTicket={loadedOrder ? handleClearTicket : undefined}
      onCharge={handleCharge}
      chargeDisabled={registerClosed}
    />
  );

  // Unidades del ticket: lo que muestra el badge del FAB
  const ticketCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <div className="flex h-screen w-full overflow-hidden bg-muted/30 relative">
      <aside className="hidden w-[220px] flex-shrink-0 border-r bg-card lg:block h-full overflow-y-auto">
        <ConfigSidebar />
      </aside>

      <div className="flex flex-1 flex-col min-w-0 min-h-0 overflow-hidden">
        <div className="flex-shrink-0">
          <AppHeader />
        </div>
        <POSLayout
          wide
          footer={
            <CashierFooter
              pendingOrders={orders}
              summary={cashState?.summary ?? null}
              sessionInvoices={sessionInvoices}
            />
          }
          main={
            <div className="space-y-6 pb-24 lg:pb-0">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  {/* Título = nombre de la caja activa; con varias cajas,
                      el propio título abre el selector (sin Select en la
                      barra de acciones). */}
                  <CashRegisterTitle
                    name={cashState?.register.name ?? "Caja"}
                    registers={cashMine}
                    selectedId={cashState?.register.id ?? null}
                    onSelect={setSelectedRegisterId}
                    selectable={isAdmin}
                  />
                  <p className="mt-1 text-sm text-muted-foreground">
                    {view === "mesas"
                      ? "Haz click en una mesa ocupada para cargar su pedido en el ticket"
                      : "Haz click en un pedido para cargarlo en el ticket"}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <CashierFilters
                    filters={filters}
                    activeView={view}
                    onViewChange={setView}
                  />
                  {/* Caja cerrada → el botón invita a abrirla. Navegación
                      SPA (no `<a href>`) para conservar la selección de
                      caja del store al entrar al cuadre. */}
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-2"
                    onClick={() => navigate("/caja/cuadre")}
                  >
                    {cashState && !cashState.activeSession ? (
                      <>
                        <LockOpen className="h-4 w-4" />
                        Abrir caja
                      </>
                    ) : (
                      <>
                        <Banknote className="h-4 w-4" />
                        Cuadre de caja
                      </>
                    )}
                  </Button>
                  <Button asChild variant="outline" size="sm" className="gap-2">
                    <a
                      href="/caja/vista-cliente"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <MonitorPlay className="h-4 w-4" />
                      Vista cliente
                    </a>
                  </Button>
                </div>
              </div>

              {main}
            </div>
          }
          sidebar={isDesktop ? ticketNode : null}
        />

        {/* FAB del ticket (solo < lg): abre el ticket en drawer.
            Ícono de caja registradora (facturación), no el carrito. */}
        <CartFab
          count={ticketCount}
          onClick={() => setTicketOpen(true)}
          label="Ver ticket"
          icon={<Calculator className="h-6 w-6" strokeWidth={2.25} />}
        />

        {/* Drawer derecho con el mismo ticket (móvil/tablet) */}
        <SideDrawer
          open={ticketOpen}
          onOpenChange={setTicketOpen}
          title="Ticket de pedido"
          showTitle={false}
          icon={<Calculator className="h-5 w-5 text-primary" />}
        >
          {!isDesktop && ticketNode}
        </SideDrawer>

        {/* Cobro: formulario con datos del cliente, efectivo y acciones de factura */}
        <ChargeDialog
          open={chargeOpen}
          onOpenChange={setChargeOpen}
          orderNumber={
            selectedOrder ? formatOrderNumber(selectedOrder.orderNumber) : undefined
          }
          orderId={selectedOrder ? Number(selectedOrder.id) : undefined}
          orderStatus={selectedOrder?.status}
          cashRegisterId={cashState?.register.id}
          onSaved={handleFacturado}
        />

        {/* Vista previa imprimible (misma tirilla térmica que en Cobrar) */}
        {receiptData && (
          <ChargeReceiptTicket
            data={receiptData}
            onClose={() => setReceiptData(null)}
          />
        )}
      </div>
    </div>
  );
}
