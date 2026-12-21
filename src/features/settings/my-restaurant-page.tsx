import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import {
  AlertCircle,
  Loader2,
  RotateCcw,
  Save,
  Store,
  Upload,
} from 'lucide-react';
import { ConfigLayout } from '@/app/layout';
import { CartaVirtualCard, ConfigSidebar } from '@/components/common';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Textarea,
} from '@/components/ui';
import { compressImage, toast } from '@/hooks';
import { locationService, restaurantService } from '@/services';
import { useRestaurantStore } from '@/store';
import { resolveStorageUrl } from '@/utils';
import type {
  ApiResponse,
  City,
  Country,
  Departament,
  MyRestaurantView,
  RestaurantStatus,
  UpdateMyRestaurantPayload,
} from '@/types';

/** El selector de Radix no admite `value=""`: esta marca significa "sin valor". */
const NO_VALUE = 'none';

/**
 * Valores que sí son una selección real de un `SelectItem`. Cualquier otra
 * cosa (p. ej. `''`) es el eco del select nativo oculto de Radix y se ignora.
 */
function isSelectValue(value: string): boolean {
  return value === NO_VALUE || /^\d+$/.test(value);
}

const restaurantSchema = z.object({
  headquarterName: z
    .string()
    .trim()
    .min(1, 'El nombre de la sede no puede quedar vacío')
    .max(100, 'Máximo 100 caracteres'),
  address: z.string().max(100, 'Máximo 100 caracteres'),
  logoUrl: z.string().max(500, 'Máximo 500 caracteres'),
  description: z.string().max(250, 'Máximo 250 caracteres'),
  phone: z
    .string()
    .max(20, 'Máximo 20 caracteres')
    .regex(/^[0-9+()\s-]*$/, 'Solo números y los símbolos + ( ) -'),
  whatsapp: z
    .string()
    .max(20, 'Máximo 20 caracteres')
    .regex(/^[0-9+()\s-]*$/, 'Solo números y los símbolos + ( ) -'),
  tipNotice: z.string().max(250, 'Máximo 250 caracteres'),
});

type RestaurantFormData = z.infer<typeof restaurantSchema>;

/**
 * Ubicación de la sede (país → departamento → ciudad). Se envía completa o
 * no se envía: no tiene sentido guardar un país sin su ciudad.
 */
interface LocationFormData {
  countryId: number;
  departamentId: number;
  cityId: number;
}

function apiErrorMessage(resp: ApiResponse<unknown>, fallback: string) {
  if (Array.isArray(resp.data)) return resp.data.join(', ');
  return resp.msg || fallback;
}

function buildUpdatePayload(
  values: RestaurantFormData,
  location: LocationFormData | null,
): UpdateMyRestaurantPayload {
  return {
    name: values.headquarterName.trim(),
    address: values.address.trim(),
    logoUrl: values.logoUrl.trim(),
    description: values.description.trim(),
    phone: values.phone.trim(),
    whatsapp: values.whatsapp.trim(),
    tipNotice: values.tipNotice.trim(),
    ...(location ? location : {}),
  };
}

/**
 * Mi restaurante (`/configuracion/mi-restaurante`): formulario con los datos
 * editables de la sede del usuario y los cinco campos de su restaurante
 * (`logo_url`, `description`, `phone`, `whatsapp`, `tip_notice`).
 *
 * La relación es 1:1: mientras la sede no tenga restaurante, el botón crea
 * la fila (`POST /restaurants/mine`); después, "Guardar cambios" persiste
 * sede y restaurante en la misma llamada (`PUT /restaurants/mine`).
 */
export function MyRestaurantPage() {
  const [view, setView] = React.useState<MyRestaurantView | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  const [countries, setCountries] = React.useState<Country[]>([]);
  const [departaments, setDepartaments] = React.useState<Departament[]>([]);
  const [cities, setCities] = React.useState<City[]>([]);
  const [countryId, setCountryId] = React.useState<number | null>(null);
  const [departamentId, setDepartamentId] = React.useState<number | null>(null);
  const [cityId, setCityId] = React.useState<number | null>(null);
  const [locationError, setLocationError] = React.useState<string | null>(null);
  const [logoUploading, setLogoUploading] = React.useState(false);
  const logoFileInputRef = React.useRef<HTMLInputElement | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    getValues,
    watch,
    formState: { errors },
  } = useForm<RestaurantFormData>({
    resolver: zodResolver(restaurantSchema),
    defaultValues: {
      headquarterName: '',
      address: '',
      logoUrl: '',
      description: '',
      phone: '',
      whatsapp: '',
      tipNotice: '',
    },
  });

  const logoUrlValue = watch('logoUrl');
  const logoPreviewUrl = resolveStorageUrl(logoUrlValue?.trim() || null);

  /**
   * Precarga el formulario con los datos que llegan del servidor (carga
   * inicial y guardado). Se llama a mano y no desde un efecto sobre `view`:
   * así una actualización parcial (p. ej. el alta del restaurante al subir el
   * logo) no pisa lo que el usuario tenga escrito en el resto del formulario.
   */
  const applyFormData = React.useCallback(
    (data: MyRestaurantView) => {
      const { headquarter, restaurant } = data;
      reset({
        headquarterName: headquarter.name,
        address: headquarter.address ?? '',
        logoUrl: restaurant?.logoUrl ?? '',
        description: restaurant?.description ?? '',
        phone: restaurant?.phone ?? '',
        whatsapp: restaurant?.whatsapp ?? '',
        tipNotice: restaurant?.tipNotice ?? '',
      });
      setCountryId(headquarter.countryId ?? null);
      setDepartamentId(headquarter.departamentId ?? null);
      setCityId(headquarter.cityId ?? null);
    },
    [reset],
  );

  const loadMine = React.useCallback(
    async (options?: { silent?: boolean }) => {
      const silent = options?.silent ?? false;
      if (!silent) {
        setLoading(true);
        setLoadError(false);
      }
      try {
        const resp = await restaurantService.getMine();
        if (resp.code === 200 && resp.data) {
          setView(resp.data);
          applyFormData(resp.data);
          setLoadError(false);
        } else {
          setLoadError(true);
          toast({
            variant: 'warning',
            title: 'No se pudo cargar tu restaurante',
            description: apiErrorMessage(resp, 'Intenta de nuevo en unos segundos.'),
          });
        }
      } catch {
        setLoadError(true);
        toast({
          variant: 'warning',
          title: 'No se pudo cargar tu restaurante',
          description: 'No se pudo conectar con el servidor.',
        });
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [applyFormData],
  );

  React.useEffect(() => {
    void loadMine();
  }, [loadMine]);

  // Catálogo de países (los departamentos y ciudades dependen del anterior).
  React.useEffect(() => {
    let active = true;
    void locationService
      .listCountries()
      .then((list) => {
        if (active) setCountries(list);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  React.useEffect(() => {
    if (!countryId) {
      setDepartaments([]);
      return;
    }
    let active = true;
    void locationService
      .listDepartaments(countryId)
      .then((list) => {
        if (active) setDepartaments(list);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [countryId]);

  React.useEffect(() => {
    if (!departamentId) {
      setCities([]);
      return;
    }
    let active = true;
    void locationService
      .listCities(departamentId)
      .then((list) => {
        if (active) setCities(list);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [departamentId]);

  const handleCountryChange = (value: string) => {
    // El select nativo oculto de Radix hace reset a '' cuando el valor aún no
    // tiene su opción (catálogo por cargar): no es una selección real.
    if (!isSelectValue(value)) return;
    setCountryId(value === NO_VALUE ? null : Number(value));
    // La ciudad pertenece al departamento anterior: se limpian los dos.
    setDepartamentId(null);
    setCityId(null);
  };

  const handleDepartamentChange = (value: string) => {
    if (!isSelectValue(value)) return;
    setDepartamentId(value === NO_VALUE ? null : Number(value));
    setCityId(null);
  };

  const handleCityChange = (value: string) => {
    if (!isSelectValue(value)) return;
    setCityId(value === NO_VALUE ? null : Number(value));
  };

  const resolveLocation = (): LocationFormData | null | 'incomplete' => {
    const picked = [countryId, departamentId, cityId];
    const somePicked = picked.some((value) => value !== null);
    const allPicked = picked.every((value) => value !== null);
    if (somePicked && !allPicked) return 'incomplete';
    return allPicked
      ? {
          countryId: countryId as number,
          departamentId: departamentId as number,
          cityId: cityId as number,
        }
      : null;
  };

  /**
   * Sube el logo elegido al servidor (mismo almacén que las imágenes de
   * productos). Solo se actualiza el campo `logoUrl` — sin `setView`, para no
   * pisar lo que el usuario haya escrito en el resto del formulario.
   */
  /**
   * Sube el logo elegido al servidor (mismo almacén que las imágenes de
   * productos). Si la sede aún no tiene creada la fila del restaurante
   * (relación 1:1), primero se crea con lo que hay en el formulario para que
   * la imagen tenga donde guardarse. El formulario no se resetea: solo se
   * actualiza el campo del logo y el estado del alta.
   */
  const handleLogoFile = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    // Permite volver a elegir el mismo archivo tras un error.
    event.target.value = '';
    if (!file) return;

    setLogoUploading(true);
    try {
      if (!view?.restaurant) {
        const values = getValues();
        const created = await restaurantService.createMine({
          description: values.description.trim(),
          phone: values.phone.trim(),
          whatsapp: values.whatsapp.trim(),
          tipNotice: values.tipNotice.trim(),
        });
        if (
          !((created.code === 200 || created.code === 201) && created.data)
        ) {
          toast({
            variant: 'warning',
            title: 'No se pudo crear el restaurante',
            description: apiErrorMessage(
              created,
              'Completa los datos e intenta de nuevo.',
            ),
          });
          return;
        }
        setView(created.data);
        useRestaurantStore.getState().setRestaurant(created.data.restaurant);
      }

      let compressed: File;
      try {
        compressed = await compressImage(file);
      } catch {
        toast({
          variant: 'warning',
          title: 'No se pudo procesar la imagen',
          description: 'Prueba con otra imagen JPG, PNG o WEBP.',
        });
        return;
      }

      const resp = await restaurantService.uploadLogo(compressed);
      const saved = resp.data?.restaurant?.logoUrl ?? '';
      if ((resp.code === 200 || resp.code === 201) && resp.data) {
        setValue('logoUrl', saved, { shouldDirty: true });
        setView(resp.data);
        useRestaurantStore.getState().setRestaurant(resp.data.restaurant);
        toast({
          title: 'Logo actualizado',
          description: 'La imagen se guardó con el resto de tus datos.',
        });
        return;
      }
      toast({
        variant: 'warning',
        title: 'No se pudo subir el logo',
        description: apiErrorMessage(resp, 'Revisa la imagen e intenta de nuevo.'),
      });
    } catch {
      toast({
        variant: 'warning',
        title: 'Sin conexión',
        description: 'No se pudo contactar con el servidor.',
      });
    } finally {
      setLogoUploading(false);
    }
  };

  const onSubmit = async (values: RestaurantFormData) => {
    const location = resolveLocation();
    if (location === 'incomplete') {
      setLocationError(
        'Completa país, departamento y ciudad, o déjalos los tres vacíos.',
      );
      return;
    }
    setLocationError(null);
    setSaving(true);
    try {
      // 1:1: si la sede aún no tiene restaurante, primero se crea la fila.
      if (!view?.restaurant) {
        const created = await restaurantService.createMine({
          logoUrl: values.logoUrl.trim(),
          description: values.description.trim(),
          phone: values.phone.trim(),
          whatsapp: values.whatsapp.trim(),
          tipNotice: values.tipNotice.trim(),
        });
        if (created.code !== 201 && created.code !== 200) {
          toast({
            variant: 'warning',
            title: 'No se pudo crear el restaurante',
            description: apiErrorMessage(created, 'Revisa los datos e intenta de nuevo.'),
          });
          return;
        }
      }

      // 2) Guardado conjunto de sede + restaurante.
      const saved = await restaurantService.updateMine(
        buildUpdatePayload(values, location),
      );
      if (saved.code === 200 && saved.data) {
        setView(saved.data);
        useRestaurantStore.getState().setRestaurant(saved.data.restaurant);
        applyFormData(saved.data);
        toast({
          title: 'Restaurante guardado',
          description: 'Los datos de la sede y del restaurante quedaron al día.',
        });
        return;
      }
      toast({
        variant: 'warning',
        title: 'No se pudieron guardar los cambios',
        description: apiErrorMessage(saved, 'Intenta de nuevo en unos segundos.'),
      });
    } catch {
      toast({
        variant: 'warning',
        title: 'Sin conexión',
        description: 'No se pudo contactar con el servidor.',
      });
    } finally {
      setSaving(false);
    }
  };

  /**
   * Activa o desactiva la carta digital desde la tarjeta "Ver mi carta
   * virtual". Reemplaza la vista con la respuesta del servidor para que el
   * badge, el QR y el enlace queden al día.
   */
  const handleStatusChange = async (status: RestaurantStatus) => {
    try {
      const resp = await restaurantService.updateStatus(status);
      if (resp.code === 200 && resp.data) {
        setView(resp.data);
        useRestaurantStore.getState().setRestaurant(resp.data.restaurant);
        toast({
          variant: status === 'active' ? 'success' : 'default',
          title:
            status === 'active' ? 'Carta digital activada' : 'Carta desactivada',
          description:
            status === 'active'
              ? 'Tus comensales ya pueden abrir la carta con el QR.'
              : 'El QR y el enlace dejan de publicar la carta.',
        });
        return;
      }
      toast({
        variant: 'warning',
        title: 'No se pudo cambiar el estado',
        description: apiErrorMessage(resp, 'Intenta de nuevo en unos segundos.'),
      });
    } catch {
      toast({
        variant: 'warning',
        title: 'Sin conexión',
        description: 'No se pudo contactar con el servidor.',
      });
    }
  };

  const hasRestaurant = Boolean(view?.restaurant);

  return (
    <ConfigLayout
      sidebar={<ConfigSidebar />}
      main={
        <div className="mx-auto max-w-4xl space-y-6">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              Mi restaurante
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Los datos de tu sede y la identidad pública de tu restaurante
            </p>
          </div>

          {loading && !view && (
            <div className="space-y-6">
              <Skeleton className="h-40 w-full rounded-lg" />
              <Skeleton className="h-72 w-full rounded-lg" />
            </div>
          )}

          {!loading && !view && (
            <Card>
              <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
                <AlertCircle className="h-10 w-10 text-muted-foreground" />
                <div>
                  <p className="font-medium">No se pudo cargar tu restaurante</p>
                  <p className="text-sm text-muted-foreground">
                    {loadError
                      ? 'Revisa tu conexión e intenta de nuevo.'
                      : 'Intenta de nuevo en unos segundos.'}
                  </p>
                </div>
                <Button
                  variant="outline"
                  className="gap-2"
                  onClick={() => void loadMine()}
                >
                  <RotateCcw className="h-4 w-4" />
                  Reintentar
                </Button>
              </CardContent>
            </Card>
          )}

          {view && (
            <form onSubmit={handleSubmit(onSubmit)} noValidate>
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Store className="h-5 w-5" />
                    Datos de la sede
                  </CardTitle>
                  <CardDescription>
                    Nombre, dirección y ubicación de la sede a la que pertenece
                    el restaurante.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="hq-name">Nombre de la sede *</Label>
                      <Input
                        id="hq-name"
                        placeholder="Sede Principal"
                        {...register('headquarterName')}
                      />
                      {errors.headquarterName && (
                        <p className="text-xs text-destructive">
                          {errors.headquarterName.message}
                        </p>
                      )}
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="hq-address">Dirección</Label>
                      <Input
                        id="hq-address"
                        placeholder="Calle 10 #20-30"
                        {...register('address')}
                      />
                      {errors.address && (
                        <p className="text-xs text-destructive">
                          {errors.address.message}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="space-y-2">
                      <Label>País</Label>
                      <Select
                        value={countryId === null ? NO_VALUE : String(countryId)}
                        onValueChange={handleCountryChange}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Selecciona un país" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={NO_VALUE}>Sin país</SelectItem>
                          {countries.map((country) => (
                            <SelectItem
                              key={country.id}
                              value={String(country.id)}
                            >
                              {country.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label>Departamento</Label>
                      <Select
                        value={
                          departamentId === null
                            ? NO_VALUE
                            : String(departamentId)
                        }
                        onValueChange={handleDepartamentChange}
                        disabled={!countryId}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Selecciona un departamento" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={NO_VALUE}>
                            Sin departamento
                          </SelectItem>
                          {departaments.map((departament) => (
                            <SelectItem
                              key={departament.id}
                              value={String(departament.id)}
                            >
                              {departament.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label>Ciudad</Label>
                      <Select
                        value={cityId === null ? NO_VALUE : String(cityId)}
                        onValueChange={handleCityChange}
                        disabled={!departamentId}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Selecciona una ciudad" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={NO_VALUE}>Sin ciudad</SelectItem>
                          {cities.map((city) => (
                            <SelectItem key={city.id} value={String(city.id)}>
                              {city.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  {locationError && (
                    <p className="text-xs text-destructive">{locationError}</p>
                  )}
                </CardContent>
              </Card>

              <Card className="mt-6">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Store className="h-5 w-5" />
                    Datos del restaurante
                  </CardTitle>
                  <CardDescription>
                    {hasRestaurant
                      ? `Identificador público: ${view.restaurant?.slug}`
                      : 'Tu sede todavía no tiene restaurante: completa estos datos y créalo.'}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="logo-url">Logo del restaurante</Label>
                    <div className="flex items-start gap-4">
                      <div className="h-16 w-16 shrink-0 overflow-hidden rounded-md border bg-muted">
                        {logoPreviewUrl ? (
                          <img
                            key={logoPreviewUrl}
                            src={logoPreviewUrl}
                            alt="Logo del restaurante"
                            className="h-full w-full object-cover"
                            onError={(event) => {
                              // `key` remonta el img al cambiar de imagen: un
                              // fallo anterior no deja el preview oculto.
                              event.currentTarget.style.display = 'none';
                            }}
                          />
                        ) : null}
                      </div>
                      <div className="flex-1 space-y-2">
                        <Input
                          id="logo-url"
                          placeholder="https://cdn.ejemplo/logo.webp"
                          {...register('logoUrl')}
                        />
                        {errors.logoUrl && (
                          <p className="text-xs text-destructive">
                            {errors.logoUrl.message}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="gap-2"
                            disabled={logoUploading}
                            onClick={() => logoFileInputRef.current?.click()}
                          >
                            {logoUploading ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Upload className="h-4 w-4" />
                            )}
                            {logoUploading ? 'Subiendo…' : 'Subir logo'}
                          </Button>
                          <p className="text-xs text-muted-foreground">
                            JPG, PNG o WEBP · se guarda en la carpeta
                            restaurant del almacén
                          </p>
                        </div>
                        <input
                          ref={logoFileInputRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="hidden"
                          onChange={(event) => void handleLogoFile(event)}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="description">Descripción</Label>
                    <Textarea
                      id="description"
                      rows={3}
                      placeholder="Comida casera con sabor de casa"
                      {...register('description')}
                    />
                    {errors.description && (
                      <p className="text-xs text-destructive">
                        {errors.description.message}
                      </p>
                    )}
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="phone">Teléfono</Label>
                      <Input
                        id="phone"
                        type="tel"
                        placeholder="300 123 4567"
                        {...register('phone')}
                      />
                      {errors.phone && (
                        <p className="text-xs text-destructive">
                          {errors.phone.message}
                        </p>
                      )}
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="whatsapp">WhatsApp</Label>
                      <Input
                        id="whatsapp"
                        type="tel"
                        placeholder="300 123 4567"
                        {...register('whatsapp')}
                      />
                      {errors.whatsapp && (
                        <p className="text-xs text-destructive">
                          {errors.whatsapp.message}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="tip-notice">Aviso de propina</Label>
                    <Textarea
                      id="tip-notice"
                      rows={2}
                      placeholder="El servicio no está incluido"
                      {...register('tipNotice')}
                    />
                    {errors.tipNotice && (
                      <p className="text-xs text-destructive">
                        {errors.tipNotice.message}
                      </p>
                    )}
                  </div>
                </CardContent>
              </Card>

              <div className="mt-6 flex justify-end">
                <Button type="submit" className="gap-2" disabled={saving}>
                  {saving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : hasRestaurant ? (
                    <Save className="h-4 w-4" />
                  ) : (
                    <Store className="h-4 w-4" />
                  )}
                  {hasRestaurant ? 'Guardar cambios' : 'Crear restaurante'}
                </Button>
              </div>
            </form>
          )}

          {view && view.cartaUrl && view.restaurant && (
            <CartaVirtualCard
              cartaUrl={view.cartaUrl}
              status={view.restaurant.status}
              onStatusChange={handleStatusChange}
            />
          )}
        </div>
      }
    />
  );
}
