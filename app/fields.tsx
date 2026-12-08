import { Form } from "./ui";
export type Option = { id: number; name: string };
export function Options({ rows }: { rows: Option[] }) {
  return (
    <>
      {rows.map((r) => (
        <option value={r.id} key={r.id}>
          {r.name}
        </option>
      ))}
    </>
  );
}
export function ItemForm({
  categories,
  item,
}: {
  categories: Option[];
  item?: Record<string, string>;
}) {
  return (
    <Form op="item" label={item ? "Save item" : "Create item"}>
      {item && <input type="hidden" name="id" value={item.id} />}
      <div className="fields">
        {[
          ["sku", "SKU"],
          ["name", "Item name"],
          ["description", "Description"],
          ["unit", "Unit of measure"],
          ["reorder_level", "Reorder level"],
        ].map(([key, label]) => (
          <label key={key}>
            {label}
            <input
              name={key}
              defaultValue={item?.[key]}
              required={key !== "description"}
              type={key === "reorder_level" ? "number" : "text"}
              min="0"
              step=".001"
            />
          </label>
        ))}
        <label>
          Category
          <select required name="category_id" defaultValue={item?.category_id}>
            <Options rows={categories} />
          </select>
        </label>
      </div>
    </Form>
  );
}
