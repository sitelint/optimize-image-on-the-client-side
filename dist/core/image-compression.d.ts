export interface CompressImageOptions {
    quality?: number;
    type?: string;
    allowedTypes?: string[];
    skipAnimated?: boolean;
}
export declare const DEFAULT_COMPRESSION_QUALITY = 0.75;
export declare const DEFAULT_COMPRESSIBLE_TYPES: string[];
export declare function isAnimatedImage(file: File): Promise<boolean>;
export declare function isCompressibleFile(file: File, allowedTypes?: string[]): boolean;
export declare function compressFile(file: File, options?: CompressImageOptions): Promise<File>;
export declare function compressFiles(files: Iterable<File>, options?: CompressImageOptions): Promise<File[]>;
