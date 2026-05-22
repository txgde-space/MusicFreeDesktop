/** 某些没有类型的新特性 */
interface Window {
    /** 获取本地字体 */
    queryLocalFonts: () => Promise<FontData[]>
}


declare interface FontData {
    family: readonly string;
    fullName: readonly string;
    postscriptName: readonly string;
    style: readonly string;
}

interface File {
    /** Electron exposes the absolute path for files received from drag/drop. */
    path: string;
}
