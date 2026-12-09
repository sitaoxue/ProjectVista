package com.projectvista;

import java.util.Map;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

final class ApiFailure extends RuntimeException {
    final int status;
    final Map<String, ?> body;

    ApiFailure(int status, String message) {
        this(status, Map.of("success", false, "message", message));
    }

    ApiFailure(int status, Map<String, ?> body) {
        this.status = status;
        this.body = body;
    }
}

@RestControllerAdvice
class ApiErrors {
    @ExceptionHandler(ApiFailure.class)
    ResponseEntity<Map<String, ?>> failure(ApiFailure error) {
        return ResponseEntity.status(error.status).body(error.body);
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    ResponseEntity<Map<String, ?>> invalidBody() {
        return ResponseEntity.badRequest().body(Map.of("success", false, "message", "请求格式无效。"));
    }

    @ExceptionHandler(DataAccessException.class)
    ResponseEntity<Map<String, ?>> databaseError() {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                .body(Map.of("success", false, "message", "数据服务暂不可用，请重试。"));
    }
}
