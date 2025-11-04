// PASTE THIS ENTIRE CODE INTO:
// src/features/workspaces/components/workspace-avatar.tsx

import Image from "next/image";
import { cn } from "@/lib/utils";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";

// 1. Import your CLIENT-SIDE Appwrite storage and config
import { storage } from "@/lib/appwrite-client";
import { IMAGES_BUCKET_ID } from "@/config";

// 2. Change the prop from 'image' to 'imageId'
interface WorkspaceAvatarProps {
  imageId?: string;
  name: string;
  className?: string;
};

export const WorkspaceAvatar = ({
  imageId,
  name,
  className
}: WorkspaceAvatarProps) => {
  let logoUrl: string | undefined = undefined;

  // 3. Build the URL if an imageId is provided
  if (imageId) {
    // --- THIS IS THE FIX ---
    // The function already returns the full URL string in your version.
    // We simply remove the ".href".
    logoUrl = storage.getFileDownload(
      IMAGES_BUCKET_ID,
      imageId
    );
  }

  // Use the generated logoUrl to render the image
  if (logoUrl) {
    return (
      <div className={cn(
        "size-10 relative rounded-md overflow-hidden",
        className,
      )}>
        <Image src={logoUrl} alt={name} fill className="object-cover" />
      </div>
    );
  }

  // Fallback logic remains the same
  return (
    <Avatar className={cn("size-10 rounded-md", className)}>
      <AvatarFallback className="text-white bg-blue-600 font-semibold text-lg uppercase rounded-md">
        {name[0]}
      </AvatarFallback>
    </Avatar>
  );
};