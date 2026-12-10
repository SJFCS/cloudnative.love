import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export function BrandMark({ className, ...props }: ComponentProps<"svg">) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={cn("size-7", className)}
      {...props}
    >
      <defs>
        <linearGradient
          id="brand-cloud"
          x1="6"
          y1="5"
          x2="27"
          y2="25"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#2D6DFF">
            <animate
              attributeName="stop-color"
              values="#2D6DFF;#35C9FF;#7A68FF;#2D6DFF"
              dur="7s"
              repeatCount="indefinite"
            />
          </stop>
          <stop offset="0.55" stopColor="#35C9FF">
            <animate
              attributeName="stop-color"
              values="#35C9FF;#7A68FF;#2D6DFF;#35C9FF"
              dur="7s"
              repeatCount="indefinite"
            />
          </stop>
          <stop offset="1" stopColor="#7A68FF">
            <animate
              attributeName="stop-color"
              values="#7A68FF;#2D6DFF;#35C9FF;#7A68FF"
              dur="7s"
              repeatCount="indefinite"
            />
          </stop>
        </linearGradient>
        <linearGradient
          id="brand-heart"
          x1="12"
          y1="14"
          x2="20"
          y2="21"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#FF86B9" />
          <stop offset="1" stopColor="#FFB38A" />
        </linearGradient>
      </defs>
      <path
        d="M8.8 25.2C4.5 25.2 1.4 22.2 1.4 18.4C1.4 14.8 4 11.9 7.5 11.4C8.1 7 11.6 3.7 16 3.7C20.1 3.7 23.6 6.8 24.4 11C28.1 11.5 30.8 14.4 30.8 17.8C30.8 21.9 27.3 25.2 22.9 25.2H8.8Z"
        fill="url(#brand-cloud)"
      />
      <path
        d="M16 21.2C14.8 19.5 11.9 17.8 11.9 15.8C11.9 14.5 12.8 13.6 14 13.6C14.8 13.6 15.5 14 16 14.6C16.5 14 17.2 13.6 18 13.6C19.2 13.6 20.1 14.5 20.1 15.8C20.1 17.8 17.2 19.5 16 21.2Z"
        fill="url(#brand-heart)"
      />
      <circle cx="26.2" cy="7.7" r="2.2" fill="#7CEEFF" fillOpacity="0.18" />
      <circle cx="26.2" cy="7.7" r="1.55" fill="#9DF7FF" />
    </svg>
  );
}
