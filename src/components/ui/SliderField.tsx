interface SliderFieldProps {
  label: string;
  valueDisplay: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  labelClassName?: string;
  valueClassName?: string;
}

export function SliderField({
  label,
  valueDisplay,
  value,
  min,
  max,
  step = 1,
  onChange,
  labelClassName = "text-slate-300",
  valueClassName = "text-slate-400 font-mono",
}: SliderFieldProps) {
  return (
    <div>
      <div className="flex justify-between mb-1">
        <span className={labelClassName}>{label}</span>
        <span className={valueClassName}>{valueDisplay}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full"
      />
    </div>
  );
}
