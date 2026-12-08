import "./style.css";
export const metadata = {
  title: "Stockroom · Inventory control",
  description: "Stock movements, inventory and replenishment",
};
export default function Root({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
