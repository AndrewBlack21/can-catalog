export function calculateProductionUnitCost({ details, profile, printer, filament }) {
  if (!details || !profile || !printer || !filament) return null;

  const filamentWeight = Number(details.filament_weight_g);
  const printHours = Number(details.print_time_hours || 0) + Number(details.print_time_minutes || 0) / 60;
  const spoolWeight = Number(filament.spool_weight_g);
  const spoolPrice = Number(filament.spool_price);
  const wastePercent = Number(profile.waste_percent || 0);

  if (!Number.isFinite(filamentWeight) || filamentWeight <= 0 ||
      !Number.isFinite(printHours) || printHours <= 0 ||
      !Number.isFinite(spoolWeight) || spoolWeight <= 0 ||
      !Number.isFinite(spoolPrice) || spoolPrice < 0) return null;

  const gramsWithWaste = filamentWeight * (1 + wastePercent / 100);
  const hours = printHours;
  const costs = {
    filament: gramsWithWaste * spoolPrice / spoolWeight,
    energy: hours * Number(printer.power_watts || 0) / 1000 * Number(printer.kwh_price || 0),
    machine: hours * Number(printer.machine_hour_cost || 0),
    labor: Number(profile.labor_minutes || 0) / 60 * Number(profile.labor_hour_cost || 0),
    packaging: Number(profile.packaging_cost || 0),
    glue: Number(profile.glue_cost || 0),
    other: Number(profile.other_cost || 0),
  };

  return {
    filamentWeight,
    printMinutes: hours * 60,
    wastePercent,
    gramsWithWaste,
    costs,
    unitCost: Object.values(costs).reduce((total, value) => total + value, 0),
  };
}
