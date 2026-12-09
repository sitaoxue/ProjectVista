package com.projectvista;

import org.springframework.boot.actuate.health.Health;
import org.springframework.boot.actuate.health.HealthIndicator;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

@Component
class SchemaHealthIndicator implements HealthIndicator {
    private final JdbcTemplate jdbc;

    SchemaHealthIndicator(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    @Override
    public Health health() {
        try {
            Integer applied = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM flyway_schema_history WHERE version IN ('1','2','3') AND success = TRUE",
                    Integer.class);
            return Integer.valueOf(3).equals(applied) ? Health.up().build() : Health.down().build();
        } catch (DataAccessException error) {
            return Health.down().build();
        }
    }
}
