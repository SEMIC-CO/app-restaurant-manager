import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ApiCashRegister } from "@/types";

interface CashRegisterTitleProps {
  /** Nombre de la caja activa: es el título de la vista de Caja. */
  name: string;
  /** Cajas de la sede: opciones del desplegable anclado al título. */
  registers: ApiCashRegister[];
  /** Caja seleccionada ahora (marca la opción activa). */
  selectedId: number | null;
  onSelect: (id: number) => void;
  /** Cambiar de caja desde el título: solo ADMINISTRADOR con > 1 caja. */
  selectable: boolean;
}

/**
 * Título de Caja: muestra el nombre de la caja activa y, si hay varias,
 * al hacer clic despliega el selector **sobre el propio título** (sin
 * añadir un Select a la barra de acciones). Clic fuera o Escape cierran.
 */
export function CashRegisterTitle({
  name,
  registers,
  selectedId,
  onSelect,
  selectable,
}: CashRegisterTitleProps) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const canSelect = selectable && registers.length > 1;

  return (
    <div ref={wrapperRef} className="relative inline-block max-w-full">
      <h1 className="text-2xl font-semibold tracking-tight">
        <button
          type="button"
          onClick={() => canSelect && setOpen((value) => !value)}
          aria-expanded={canSelect ? open : undefined}
          aria-haspopup={canSelect ? "listbox" : undefined}
          disabled={!canSelect}
          className={cn(
            "inline-flex max-w-full items-center gap-1.5 rounded-md text-left",
            canSelect &&
              "cursor-pointer transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            open && "text-primary",
          )}
        >
          <span className="truncate">{name}</span>
          {canSelect && (
            <ChevronDown
              className={cn(
                "h-5 w-5 shrink-0 opacity-60 transition-transform",
                open && "rotate-180",
              )}
            />
          )}
        </button>
      </h1>

      {canSelect && open && (
        <ul
          role="listbox"
          aria-label="Seleccionar caja"
          className="absolute left-0 top-full z-50 mt-2 w-64 overflow-hidden rounded-md border bg-popover text-popover-foreground shadow-lg"
        >
          {registers.map((cashRegister) => {
            const isSelected = cashRegister.id === selectedId;
            return (
              <li key={cashRegister.id} role="option" aria-selected={isSelected}>
                <button
                  type="button"
                  onClick={() => {
                    onSelect(cashRegister.id);
                    setOpen(false);
                  }}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm transition-colors hover:bg-muted"
                >
                  <span className="truncate">
                    {cashRegister.name}
                    {!cashRegister.isActive && " (inactiva)"}
                  </span>
                  {isSelected && (
                    <Check className="h-4 w-4 shrink-0 text-primary" />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
