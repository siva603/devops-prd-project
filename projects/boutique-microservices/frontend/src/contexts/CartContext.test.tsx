import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { CartProvider, useCart } from './CartContext';
import { Product } from '../types';

const sampleProduct: Product = {
  id: 'p1',
  name: 'Silk Scarf',
  description: 'Silk accessory',
  price: 50,
  imageUrl: '/product-images/placeholder.jpg',
  category: 'Accessories',
  inventory: 10,
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
};

const CartHarness: React.FC = () => {
  const { items, total, itemCount, addItem, updateQuantity, removeItem, clearCart } = useCart();
  return (
    <div>
      <span data-testid="count">{itemCount}</span>
      <span data-testid="total">{total}</span>
      <span data-testid="items">{items.length}</span>
      <button onClick={() => addItem(sampleProduct)}>Add</button>
      <button onClick={() => updateQuantity('p1', 3)}>SetQty3</button>
      <button onClick={() => removeItem('p1')}>Remove</button>
      <button onClick={() => clearCart()}>Clear</button>
    </div>
  );
};

describe('CartContext', () => {
  test('adds, updates, removes, and clears cart items', () => {
    render(
      <CartProvider>
        <CartHarness />
      </CartProvider>
    );

    fireEvent.click(screen.getByText('Add'));
    expect(screen.getByTestId('count').textContent).toBe('1');
    expect(screen.getByTestId('total').textContent).toBe('50');

    fireEvent.click(screen.getByText('SetQty3'));
    expect(screen.getByTestId('count').textContent).toBe('3');
    expect(screen.getByTestId('total').textContent).toBe('150');

    fireEvent.click(screen.getByText('Remove'));
    expect(screen.getByTestId('items').textContent).toBe('0');

    fireEvent.click(screen.getByText('Add'));
    fireEvent.click(screen.getByText('Clear'));
    expect(screen.getByTestId('count').textContent).toBe('0');
  });
});
