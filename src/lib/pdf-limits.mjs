export const TARGET=2_000_000;
export function inputLimit(value){
 const mb=Number(value||200);
 return (Number.isInteger(mb)&&mb>=100&&mb<=500?mb:200)*1_000_000;
}
export const INPUT_MAX=inputLimit(process.env.ARY_PDF_MAX_MB);
export const OUTPUT_MAX=INPUT_MAX*2;
export function compressionArgs(input,output,dpi){
 return ['-dSAFER','-dBATCH','-dNOPAUSE','-q','-sDEVICE=pdfwrite','-dCompatibilityLevel=1.4','-dDetectDuplicateImages=true','-dCompressFonts=true','-dDownsampleColorImages=true','-dDownsampleGrayImages=true','-dDownsampleMonoImages=true','-dColorImageDownsampleType=/Bicubic','-dGrayImageDownsampleType=/Bicubic','-dColorImageDownsampleThreshold=1.0','-dGrayImageDownsampleThreshold=1.0','-dColorImageResolution='+dpi,'-dGrayImageResolution='+dpi,'-dMonoImageResolution='+Math.max(72,dpi),'-dAutoFilterColorImages=false','-dColorImageFilter=/DCTEncode','-dAutoFilterGrayImages=false','-dGrayImageFilter=/DCTEncode','-dPassThroughJPEGImages=false','-dPassThroughJPXImages=false','-sOutputFile='+output,'-f',input];
}
