/** True for a phone, and for a tablet without a mouse: the levels need keys or a controller. */
export const phone = ({ matchMedia, screen }) => !matchMedia('(any-pointer: fine)').matches || Math.min(screen.width, screen.height) < 600;
