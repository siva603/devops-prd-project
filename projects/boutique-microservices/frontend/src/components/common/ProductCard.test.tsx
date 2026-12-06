import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import ProductCard from './ProductCard';
import { Product } from '../../types';

const mockNavigate = jest.fn();

jest.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
}));

const sampleProduct: Product = {
  id: 'p1',
  name: 'Silk Evening Gown',
  description: 'Hand-tailored silk gown',
  price: 899.99,
  originalPrice: 1099.99,
  imageUrl: '/product-images/silk-evening-gown.jpg',
  category: 'Dresses',
  inventory: 5,
  rating: 4.5,
  reviewCount: 12,
  isNew: true,
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
};

describe('ProductCard', () => {
  test('renders product price and handles add to cart in grid view', () => {
    const onAddToCart = jest.fn();
    render(<ProductCard product={sampleProduct} onAddToCart={onAddToCart} />);

    expect(screen.getByText('$899.99')).toBeInTheDocument();
    expect(screen.getByText('$1099.99')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /add to cart/i }));
    expect(onAddToCart).toHaveBeenCalledWith(sampleProduct);
  });

  test('renders product price in list view', () => {
    const onAddToCart = jest.fn();
    render(<ProductCard product={sampleProduct} onAddToCart={onAddToCart} variant="list" />);

    expect(screen.getByText('$899.99')).toBeInTheDocument();
  });
});
