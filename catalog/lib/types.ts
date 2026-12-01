// The catalogue's own data model. This is what a real backend would hand back: complete and verbose.
// The MCP server never passes these objects to a model as they are; it shapes them first.
export type Availability = 'in_stock' | 'made_to_order' | 'reserved' | 'sold'
export interface Material { name: string; family: string; construction: 'solid' | 'veneer' | 'upholstery' | 'detail'; finish: string | null }
export interface Piece {
  id: string; title: string; category: string; category_synonyms: string[]
  designer: string; seller_id: string; year: number; period: string; styles: string[]
  materials: Material[]
  dimensions_cm: { width: number; depth: number; height: number; extended_width?: number; seat_height?: number }
  weight_kg: number
  price: { amount: number; currency: string; price_on_request: boolean }
  availability: Availability; quantity: number; lead_time_weeks: number | null
  condition: string; description: string; listed_at: string
}
export interface Seller { id: string; name: string; kind: string; city: string; country: string; currency: string; ships_to: string[]; verified: boolean }
export interface ProjectItem { piece_id: string; room: string; note: string | null; quantity: number; price_at_save: { amount: number; currency: string } | null; added_at: string }
export interface Project { id: string; account_id: string; name: string; client: string | null; budget: number | null; currency: string; brief: Record<string, unknown>; items: ProjectItem[]; version: number; created_at: string; updated_at: string }
export interface Account { id: string; name: string; role: 'designer' | 'homeowner' | 'seller'; seller_id: string | null; created_at: string }
