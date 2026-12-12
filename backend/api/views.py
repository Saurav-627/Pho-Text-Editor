import logging
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from .ocr_service import process_ocr_image
from .cleanup_service import inpaint_text_region

logger = logging.getLogger(__name__)

class OcrView(APIView):
    """
    POST /api/ocr/
    Accepts multipart/form-data with 'file'.
    Returns detected text words with bounding boxes and confidence scores.
    """
    def post(self, request, *args, **kwargs):
        uploaded_file = request.FILES.get('file')
        if not uploaded_file:
            return Response(
                {
                    "isErroredOnProcessing": True,
                    "errorMessage": "No file uploaded. Please supply a 'file' parameter."
                },
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            image_bytes = uploaded_file.read()
            result = process_ocr_image(image_bytes, filename=uploaded_file.name)
            return Response(result, status=status.HTTP_200_OK)
        except Exception as e:
            logger.exception("OCR Processing Error")
            return Response(
                {
                    "words": [],
                    "isErroredOnProcessing": True,
                    "errorMessage": f"OCR processing failed: {str(e)}",
                    "errorDetails": str(e)
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class CleanupTextView(APIView):
    """
    POST /api/cleanup-text/
    Accepts JSON with 'imageDataUrl' and 'bounds'.
    Returns cleaned image data URL with text seamlessly inpainted.
    """
    def post(self, request, *args, **kwargs):
        data = request.data
        image_data_url = data.get("imageDataUrl")
        bounds = data.get("bounds")

        if not image_data_url or not bounds:
            return Response(
                {"error": "Both 'imageDataUrl' and 'bounds' are required."},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            cleaned_data_url = inpaint_text_region(image_data_url, bounds)
            return Response(
                {"cleanedImageDataUrl": cleaned_data_url},
                status=status.HTTP_200_OK
            )
        except Exception as e:
            logger.exception("Inpainting Cleanup Error")
            return Response(
                {"error": f"Cleanup failed: {str(e)}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class HealthView(APIView):
    """
    GET /api/health/
    Health and capability check.
    """
    def get(self, request, *args, **kwargs):
        return Response({
            "status": "healthy",
            "service": "PhoText Engine API",
            "capabilities": {
                "ocr": "RapidOCR ONNX Runtime",
                "inpainting": "OpenCV Fast Marching Telea",
                "pdf_support": True
            }
        })
