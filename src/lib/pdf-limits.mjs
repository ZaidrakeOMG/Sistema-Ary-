export const TARGET=5_000_000;
export function inputLimit(value){
 const mb=Number(value||500);
 // Upgrade the previous default so existing installations can accept larger files.
 if(mb===200)return 500_000_000;
 return (Number.isInteger(mb)&&mb>=100&&mb<=500?mb:500)*1_000_000;
}
export const INPUT_MAX=inputLimit(process.env.ARY_PDF_MAX_MB);
export const OUTPUT_MAX=Math.min(INPUT_MAX*2,500_000_000);
export function compressionArgs(input,output,dpi){
 return ['-dSAFER','-dBATCH','-dNOPAUSE','-q','-sDEVICE=pdfwrite','-dCompatibilityLevel=1.4','-dDetectDuplicateImages=true','-dCompressFonts=true','-dDownsampleColorImages=true','-dDownsampleGrayImages=true','-dDownsampleMonoImages=true','-dColorImageDownsampleType=/Bicubic','-dGrayImageDownsampleType=/Bicubic','-dColorImageDownsampleThreshold=1.0','-dGrayImageDownsampleThreshold=1.0','-dColorImageResolution='+dpi,'-dGrayImageResolution='+dpi,'-dMonoImageResolution='+Math.max(72,dpi),'-dAutoFilterColorImages=false','-dColorImageFilter=/DCTEncode','-dAutoFilterGrayImages=false','-dGrayImageFilter=/DCTEncode','-dPassThroughJPEGImages=false','-dPassThroughJPXImages=false','-sOutputFile='+output,'-f',input];
}
