export function generateColors(n: number) {
  const base = ["#e65f5c", "#4e79a7", "#59a14f", "#f28e2b", "#b07aa1", "#76b7b2", "#edc948", "#9c755f"];
  const colors = [...base];
  for (let i = colors.length; i < n; i++) {
    const hue = (i * 137.508) % 360;
    colors.push(`hsl(${hue.toFixed(0)} 58% 52%)`);
  }
  return colors.slice(0, n);
}
