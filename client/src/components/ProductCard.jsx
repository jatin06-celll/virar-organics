import { Link } from 'react-router-dom';
import { ShoppingBag } from 'lucide-react';
import toast from 'react-hot-toast';
import { Badge, Button, Card } from './ui/index.js';
import { ProductImage } from './ProductImage.jsx';
import { formatPaise } from '../utils/format.js';
import { useCart } from '../hooks/useCart.js';
import { cn } from '../utils/cn.js';

export function ProductCard({ product }) {
  const { addItem } = useCart();
  const outOfStock = !product.inStock || product.stock <= 0;
  const lowStock = !outOfStock && product.stock <= 5;

  function handleAddToCart() {
    if (outOfStock) return;
    addItem(product, 1);
    toast.success(`Added ${product.name} to cart`);
  }

  return (
    <Card
      className={cn(
        'flex flex-col overflow-hidden transition-shadow hover:shadow-md',
        outOfStock && 'opacity-75'
      )}
    >
      <Link to={`/products/${product.id}`} className="relative block aspect-square bg-canvas">
        <ProductImage
          src={product.imageUrl}
          alt={product.name}
          className="h-full w-full"
        />
        {outOfStock && (
          <Badge variant="danger" className="absolute left-2.5 top-2.5">
            Out of stock
          </Badge>
        )}
        {lowStock && (
          <Badge variant="accent" className="absolute left-2.5 top-2.5">
            Only {product.stock} left
          </Badge>
        )}
      </Link>

      <div className="flex flex-1 flex-col p-3.5 sm:p-4">
        {product.category?.name && (
          <span className="text-xs font-medium text-primary-700">{product.category.name}</span>
        )}
        <Link
          to={`/products/${product.id}`}
          className="mt-1 line-clamp-2 text-sm font-semibold text-slate-900 hover:text-primary-700 sm:text-base"
        >
          {product.name}
        </Link>

        <div className="mt-auto pt-3">
          <p className="text-base font-bold text-slate-900 price-tabular">
            {formatPaise(product.pricePaise)}
          </p>
          <Button
            variant={outOfStock ? 'secondary' : 'primary'}
            size="sm"
            disabled={outOfStock}
            onClick={handleAddToCart}
            className="mt-2.5 w-full"
          >
            <ShoppingBag className="h-4 w-4" />
            {outOfStock ? 'Out of stock' : 'Add to cart'}
          </Button>
        </div>
      </div>
    </Card>
  );
}
