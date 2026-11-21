CXX = g++
MYSQL_INC = -I/usr/local/mysql/include/mysql -I/usr/include/mysql -I/usr/include/mariadb/
MYSQL_LIB = -L/usr/local/mysql/lib/mysql -L/usr/lib/mysql -L/usr/lib/mariadb/ -L/usr/lib64/mysql -lmariadb

all: judge_client judge_client.http

judge_client: judge_client.o
	$(CXX) -Wall -o judge_client judge_client.o $(MYSQL_LIB)

judge_client.o: judge_client.cc
	$(CXX) -Wall -c $(MYSQL_INC) -DOJ_USE_MYSQL judge_client.cc

judge_client.http: judge_client.cc
	$(CXX) -o judge_client.http -O2 judge_client.cc

clean:
	rm -f judge_client judge_client.http judge_client.o
